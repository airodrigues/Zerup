import { z } from "zod";
import { and, desc, eq, exists, gt, inArray, isNull, ne, notExists, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import {
  addMemberSchema, personalInviteSchema, type PersonalInvite,
  createGroupSchema,
  notesSchema,
  updateGroupSchema,
  type GroupDetail,
  type GroupSummary,
} from "../../shared/schemas";
import { personalMessage, whatsappLink } from "../../shared/invite-text";
import { normalizePhone } from "../../shared/phone";
import { addPersonFor, issueAccessLink } from "./people";
import { splitUserIds, type SplitInput } from "../../shared/split";
import { parseWhatsappGroupLink } from "../../shared/whatsapp";
import { requireUser } from "../auth/middleware";
import { expenses, departures, accessRequests, groupMembers, groups, invites, shares, users, type GroupRow, type UserRow } from "../db/schema";
import { fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { recordActivity } from "../lib/activity";
import { pushCtx, pushActivity } from "../lib/push";
import { linkToken, newId, now } from "../lib/ids";
import {
  groupDebts,
  isMember,
  memberCounts,
  memberNamesByGroup,
  memberIds,
  netsByUser,
  peopleByIds,
  rowsInvolving,
  rowsOfGroup,
  toMoney,
} from "../lib/ledger";
import { canInvolve } from "../lib/people";

export const groupRoutes = new Hono<AppEnv>();
groupRoutes.use(requireUser);

function summary(g: GroupRow, memberCount: number, memberNames: string[], myBalances: GroupSummary["myBalances"], archived: boolean): GroupSummary {
  return {
    id: g.id,
    name: g.name,
    groupType: g.groupType,
    memberCount,
    memberNames,
    myBalances,
    deletedAt: g.deletedAt,
    archived,
    version: g.version,
  };
}

/** Somente membros acessam o grupo. */
async function loadGroup(c: Ctx, opts: { allowDeleted?: boolean } = {}): Promise<GroupRow> {
  const id = c.req.param("id") ?? "";
  const g = (await c.var.db.select().from(groups).where(eq(groups.id, id)).limit(1))[0];
  if (!g || (!(await isMember(c.var.db, id, c.var.user.id)))) fail("not_found", "Grupo não encontrado.");
  if (g.deletedAt !== null && !opts.allowDeleted) fail("gone", "Este grupo foi excluído.");
  return g;
}

function requireCreator(c: Ctx, group: GroupRow) {
  if (group.createdBy !== c.var.user.id) fail("forbidden", "Só quem criou o grupo pode fazer isso.");
}

async function detail(c: Ctx, g: GroupRow, rowsForClosing?: Awaited<ReturnType<typeof rowsOfGroup>>): Promise<GroupDetail> {
  const db = c.var.db;
  const ids = await memberIds(db, g.id);
  const rows = rowsForClosing ?? (g.deletedAt === null ? await rowsOfGroup(db, g.id) : []);
  const debts = groupDebts(rows, g.simplifyByDefault);
  const nets = netsByUser(rows);
  const involved = new Set(rows.map((row) => row.userId));
  const people = await peopleByIds(db, new Set([...ids, ...nets.keys(), ...(g.whiteboardUpdatedBy ? [g.whiteboardUpdatedBy] : [])]));
  let defaultSplit: SplitInput | null = null;
  try {
    defaultSplit = g.defaultSplit ? (JSON.parse(g.defaultSplit) as SplitInput) : null;
  } catch {
    defaultSplit = null;
  }
  const pending = await db.select({ id: invites.userId }).from(invites)
    .where(and(eq(invites.groupId, g.id), isNull(invites.usedAt), gt(invites.expiresAt, now())));
  const validInvites = db.select({id: invites.id}).from(invites).where(and(eq(invites.groupId,g.id),isNull(invites.usedAt),gt(invites.expiresAt,now())));
  const requests = g.createdBy === c.var.user.id ? await db.select({ id: accessRequests.id, name: users.name, participant: accessRequests.participant })
    .from(accessRequests).innerJoin(users, eq(users.id, accessRequests.requester))
    .where(and(eq(accessRequests.groupId, g.id), gt(accessRequests.expiresAt, now()), or(eq(accessRequests.code,g.inviteCode ?? ""), inArray(accessRequests.inviteId, validInvites)))) : [];
  const [mine] = await db.select({ at: groupMembers.archivedAt }).from(groupMembers).where(and(eq(groupMembers.groupId, g.id), eq(groupMembers.userId, c.var.user.id)));
  const outros = people
    .filter((p) => ids.includes(p.id) && p.id !== c.var.user.id)
    .map((p) => p.name)
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  return {
    ...summary(g, ids.length, outros, toMoney(nets.get(c.var.user.id) ?? new Map()), !!mine?.at),
    closedAt: g.closedAt,
    creatorId: g.createdBy, autoJoin: g.autoJoin, requests,
    hasPending: debts.length > 0,
    canClose: g.createdBy === c.var.user.id,
    hasActivity: rows.length > 0,
    pendingInviteIds: pending.map((row) => row.id),
    simplifyByDefault: g.simplifyByDefault,
    whatsappUrl: g.whatsappUrl,
    notes: {
      text: g.whiteboard ?? "",
      version: g.whiteboardVersion,
      updatedAt: g.whiteboardUpdatedAt,
      updatedByName: people.find((p) => p.id === g.whiteboardUpdatedBy)?.name ?? null,
    },
    inviteCode: g.createdBy === c.var.user.id && (g.inviteExpiresAt ?? 0) > now() ? g.inviteCode : null,
    defaultSplit,
    members: people.filter((p) => ids.includes(p.id)).map((p) => ({
      ...p, balances: toMoney(nets.get(p.id) ?? new Map()), hasActivity: involved.has(p.id),
    })),
    former: people.filter((p) => !ids.includes(p.id) && involved.has(p.id)).map((p) => ({ ...p, balances: toMoney(nets.get(p.id) ?? new Map()) })),
    transfers: debts,
    debts: debts.filter(d => d.from === c.var.user.id || d.to === c.var.user.id || (g.createdBy === c.var.user.id && people.some(p => (p.id === d.from || p.id === d.to) && p.registrationStatus !== "confirmed"))),
  };
}

groupRoutes.get("/", async (c) => {
  const db = c.var.db;
  const me = c.var.user.id;
  const rows = await db
    .select({ group: groups, member: groupMembers.userId, archivedAt: groupMembers.archivedAt })
    .from(groups)
    .leftJoin(groupMembers, and(eq(groupMembers.groupId, groups.id), eq(groupMembers.userId, me)))
    .where(eq(groupMembers.userId, me))
    .orderBy(desc(groups.updatedAt));
  // A lista de grupos pode ultrapassar o limite de parâmetros do D1.
  const counts = new Map<string, number>();
  const names = new Map<string, string[]>();
  for (let i = 0; i < rows.length; i += 90) {
    const ids = rows.slice(i, i + 90).map(r => r.group.id);
    for (const [id, count] of await memberCounts(db, ids)) counts.set(id, count);
    for (const [id, list] of await memberNamesByGroup(db, ids, me)) names.set(id, list);
  }

  // líquido de quem está logado em cada grupo: basta somar as próprias partes
  const myNets = new Map<string, Map<string, number>>();
  for (const r of await rowsInvolving(db, me)) {
    if (r.groupId === null || r.userId !== me) continue;
    const byCur = myNets.get(r.groupId) ?? new Map<string, number>();
    byCur.set(r.currency, (byCur.get(r.currency) ?? 0) + r.paid - r.owed);
    myNets.set(r.groupId, byCur);
  }

  const toSummary = (r: typeof rows[number]) => summary(r.group, counts.get(r.group.id) ?? 0, names.get(r.group.id) ?? [], toMoney(myNets.get(r.group.id) ?? new Map()), r.archivedAt !== null);
  const all = rows.filter(r => r.member).map(toSummary);
  return c.json({ groups: all.filter((g) => g.deletedAt === null), deleted: all.filter((g) => g.deletedAt !== null) });
});

groupRoutes.post("/", async (c) => {
  const body = await readBody(c, createGroupSchema);
  const db = c.var.db;
  const me = c.var.user.id;
  const others = [...new Set(body.memberIds)].filter((id) => id !== me);
  for (const id of others) {
    if (!(await canInvolve(db, me, id))) fail("invalid", "Só dá para colocar no grupo quem está na sua lista de amigos.");
  }
  const t = now();
  const id = newId();
  const members = [me, ...others];

  await db.batch([
    db.insert(groups).values({ id, name: body.name, groupType: body.groupType, simplifyByDefault: true, createdBy: me, createdAt: t, updatedAt: t }),
    ...members.map((userId) => db.insert(groupMembers).values({ groupId: id, userId, addedBy: me, createdAt: t })),
  ]);
  const created = (await db.select().from(groups).where(eq(groups.id, id)))[0]!;
  await recordActivity(db, { actorId: me, kind: "group_created", recipients: members, groupId: id, data: { groupName: body.name } }, pushCtx(c));
  return c.json({ group: await detail(c, created) });
});

groupRoutes.get("/:id", async (c) => {
  const g = await loadGroup(c, { allowDeleted: true });
  return c.json({ group: await detail(c, g) });
});

groupRoutes.patch("/:id", async (c) => {
  const g = await loadGroup(c);
  requireCreator(c, g);
  const body = await readBody(c, updateGroupSchema);
  if (g.closedAt !== null && body.simplifyByDefault !== undefined && body.simplifyByDefault !== g.simplifyByDefault) fail("conflict", "Reabra a conta para mudar os acertos.");
  let whatsappUrl: string | null | undefined = undefined;
  if (body.whatsappUrl !== undefined) {
    whatsappUrl = body.whatsappUrl === null || body.whatsappUrl.trim() === "" ? null : parseWhatsappGroupLink(body.whatsappUrl);
    if (body.whatsappUrl && body.whatsappUrl.trim() !== "" && whatsappUrl === null) {
      fail("invalid", "Este link não parece um convite de grupo do WhatsApp (chat.whatsapp.com).", { field: "whatsappUrl" });
    }
  }
  if (body.defaultSplit) {
    // a divisão padrão só pode citar quem está no grupo
    const members = new Set(await memberIds(c.var.db, g.id));
    if (!splitUserIds(body.defaultSplit).every((u) => members.has(u))) {
      fail("invalid", "A divisão padrão cita alguém que não está no grupo.");
    }
  }
  const updated = await c.var.db
    .update(groups)
    .set({
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.groupType !== undefined ? { groupType: body.groupType } : {}),
      ...(body.simplifyByDefault !== undefined ? { simplifyByDefault: body.simplifyByDefault } : {}),
      ...(whatsappUrl !== undefined ? { whatsappUrl } : {}),
      ...(body.defaultSplit !== undefined ? { defaultSplit: body.defaultSplit ? JSON.stringify(body.defaultSplit) : null } : {}),
      updatedAt: now(),
      version: sql`${groups.version} + 1`,
    })
    .where(and(eq(groups.id, g.id), eq(groups.version, body.version)))
    .returning();
  if (updated.length === 0) fail("conflict", "Alguém alterou este grupo enquanto você editava. Confira e tente de novo.");
  return c.json({ group: await detail(c, updated[0]!) });
});

groupRoutes.post("/:id/members", async (c) => {
  const g = await loadGroup(c);
  requireCreator(c, g);
  const body = await readBody(c, addMemberSchema);
  await includeMember(c, g, await groupFriend(c, body.personId));
  return c.json({ group: await detail(c, g) });
});

async function groupFriend(c: Ctx, personId: string) {
  const db = c.var.db;
  const me = c.var.user.id;
  const target = (await db.select().from(users).where(eq(users.id, personId)).limit(1))[0];
  if (!target || target.id === me || !(await canInvolve(db, me, target.id))) fail("not_found", "Pessoa não encontrada na sua lista de amigos.");
  return target;
}

async function includeMember(c: Ctx, g: GroupRow, target: UserRow) {
  const db = c.var.db;
  const me = c.var.user.id;
  if(target.erasedAt) fail("invalid","Conta excluída.");
  const current = await memberIds(db, g.id);
  if (!current.includes(target.id)) {
    const t = now();
    await db.batch([
      db.delete(accessRequests).where(and(eq(accessRequests.groupId,g.id),eq(accessRequests.requester,target.id))),
      db.delete(departures).where(and(eq(departures.groupId,g.id), eq(departures.userId,target.id))),
      db.insert(groupMembers).values({ groupId: g.id, userId: target.id, addedBy: me, createdAt: t }),
      db.update(groups).set({ updatedAt: t }).where(eq(groups.id, g.id)),
    ]);
    await recordActivity(db, {
      actorId: me,
      kind: "group_joined",
      recipients: [...current, target.id],
      groupId: g.id,
      data: { groupName: g.name, personName: target.name },
    }, pushCtx(c));
  }
}

groupRoutes.post("/:id/personal-invites", async (c) => {
  const g = await loadGroup(c);
  requireCreator(c, g);
  const body = await readBody(c, personalInviteSchema);
  if ("phone" in body && body.phone && !normalizePhone(body.phone)) fail("invalid", "Informe um celular válido.");
  const id = "personId" in body ? body.personId : (await addPersonFor(c, body)).person.id;
  const target = await isMember(c.var.db, g.id, id)
    ? (await c.var.db.select().from(users).where(eq(users.id, id)))[0]
    : await groupFriend(c, id);
  if (!target || target.id === c.var.user.id) fail("invalid", "Informe o celular desta pessoa para enviar o convite.");
  const first = target.registrationStatus !== "confirmed";
  await includeMember(c, g, target);
  // O cadastro já ativo só recebe o endereço do grupo, sem credencial de acesso.
  const url = first ? await issueAccessLink(c, target, "invite", g.id)
    : new URL("/grupos/" + g.id, c.req.url).href;
  const result: PersonalInvite = {
    person: { id, name: target.name, phone: null, registrationStatus: first ? "invited" : "confirmed" },
    kind: first ? "invite" : "member",
    url,
    whatsappUrl: whatsappLink(target.createdBy === c.var.user.id && target.registrationStatus !== "confirmed" ? target.phone ?? "" : "", personalMessage(c.var.user.name, g.name, url, first)),
  };
  c.header("Cache-Control", "no-store");
  return c.json(result);
});

groupRoutes.delete("/:id/personal-invites/:personId", async (c) => {
  const g = await loadGroup(c);
  requireCreator(c, g);
  const db = c.var.db;
  const id = c.req.param("personId");
  const t = now();
  // Revogar mantém a participação e as despesas já lançadas.
  const revoked = await db.update(invites).set({ usedAt: t }).where(and(
    eq(invites.groupId, g.id), eq(invites.userId, id), eq(invites.kind, "invite"),
    eq(invites.createdBy, c.var.user.id),
    isNull(invites.usedAt), gt(invites.expiresAt, t),
  )).returning({ id: invites.id });
  if (revoked.length) await db.delete(accessRequests).where(and(eq(accessRequests.groupId,g.id),eq(accessRequests.participant,id)));
  if (!revoked.length) fail("not_found", "Você não tem um convite ativo para essa pessoa neste grupo.");
  await db.update(users).set({ registrationStatus: "dummy", updatedAt: t })
    .where(and(eq(users.id, id), eq(users.registrationStatus, "invited"),
      sql`not exists (select 1 from invites where user_id = ${id} and used_at is null)`));
  return c.json({ ok: true });
});

/** Não deixar o selo de convite na lista de amigos após cancelar o último link. */
function syncInvitedPeople(c: Ctx, groupId: string, t: number) {
  const db = c.var.db;
  const revoked = db.select({ id: invites.userId }).from(invites)
    .where(and(eq(invites.groupId, groupId), eq(invites.usedAt, t)));
  return db.update(users).set({ registrationStatus: "dummy", updatedAt: t })
    .where(and(eq(users.registrationStatus, "invited"), inArray(users.id, revoked),
      notExists(db.select({ id: invites.id }).from(invites)
        .where(and(eq(invites.userId, users.id), isNull(invites.usedAt), gt(invites.expiresAt, t))))));
}

groupRoutes.delete("/:id/members/:userId", async (c) => {
  const g = await loadGroup(c);
  const db = c.var.db;
  const userId = c.req.param("userId");
  if (userId !== c.var.user.id) requireCreator(c, g);
  if (userId === g.createdBy) fail("conflict", "Transfira o grupo antes de sair.");
  if (!(await isMember(db, g.id, userId))) fail("not_found", "Esta pessoa não está no grupo.");
  const t = now();
  const member = and(eq(groupMembers.groupId, g.id), eq(groupMembers.userId, userId));
  const others = db.select({ id: groupMembers.userId }).from(groupMembers)
    .where(and(eq(groupMembers.groupId, g.id), ne(groupMembers.userId, userId)));
  const activity = db.select({ id: expenses.id }).from(expenses)
    .innerJoin(shares, eq(shares.expenseId, expenses.id))
    .where(and(eq(expenses.groupId, g.id), isNull(expenses.deletedAt), eq(shares.userId, userId)));
  // Conferir na própria gravação, inclusive se outro participante acabou de lançar uma despesa.
  const removed = notExists(db.select({ id: groupMembers.userId }).from(groupMembers).where(member));
  const [left, updated] = await db.batch([
    db.delete(groupMembers).where(and(member, exists(others), userId === c.var.user.id ? undefined : notExists(activity),
      exists(db.select({ id: groups.id }).from(groups).where(and(eq(groups.id, g.id), isNull(groups.deletedAt)))),
    )).returning({ id: groupMembers.userId }),
    db.update(groups).set({
      defaultSplit: sql`case when instr(${groups.defaultSplit}, ${userId}) > 0 then null else ${groups.defaultSplit} end`,
      updatedAt: t, version: sql`${groups.version} + 1`,
    }).where(and(eq(groups.id, g.id), removed)).returning(),
    db.update(invites).set({ usedAt: t }).where(and(removed, eq(invites.groupId, g.id), isNull(invites.usedAt),
      or(eq(invites.userId, userId), eq(invites.createdBy, userId)))),
    syncInvitedPeople(c, g.id, t),
    db.insert(departures).select(db.select({ groupId: sql<string>`${g.id}`.as("gid"), userId: sql<string>`${userId}`.as("uid"), leftAt:sql<number>`${t}`.as("at") }).from(users)
      .where(and(eq(users.id,userId),removed,exists(activity)))).onConflictDoNothing(),
    db.update(expenses).set({nextRepeatDate:null,repeatInterval:"never"})
      .where(and(removed,eq(expenses.groupId,g.id),inArray(expenses.id,activity))),
  ]);
  if (!left.length) {
    if (!(await others.limit(1)).length) fail("conflict", "Só você está no grupo. Se ele estiver sem lançamentos, use Excluir grupo.");
    fail("conflict", "Não é possível remover quem participa de despesas ou acertos neste grupo.");
  }
  if (userId === c.var.user.id) return c.json({ left: true });
  return c.json({ group: await detail(c, updated[0]!) });
});

groupRoutes.delete("/:id", async (c) => {
  const g = await loadGroup(c);
  requireCreator(c, g);
  const t = now();
  const db = c.var.db;
  const activity = db.select({ id: expenses.id }).from(expenses)
    .where(and(eq(expenses.groupId, g.id), isNull(expenses.deletedAt)));
  const [updated] = await db.batch([
    db.update(groups)
      .set({ deletedAt: t, deletedBy: c.var.user.id, inviteCode: null, updatedAt: t, version: sql`${groups.version} + 1` })
      .where(and(eq(groups.id, g.id), isNull(groups.deletedAt), notExists(activity)))
      .returning(),
    db.update(invites).set({ usedAt: t }).where(and(eq(invites.groupId, g.id), isNull(invites.usedAt),
      exists(db.select({ id: groups.id }).from(groups).where(and(eq(groups.id, g.id), eq(groups.deletedAt, t)))))),
    syncInvitedPeople(c, g.id, t),
  ]);
  if (!updated.length) fail("conflict", "Grupos com despesas ou acertos não podem ser excluídos, mesmo com saldo zerado.");
  return c.json({ group: await detail(c, updated[0]!) });
});

groupRoutes.post("/:id/restore", async (c) => {
  const g = await loadGroup(c, { allowDeleted: true });
  requireCreator(c, g);
  const updated = await c.var.db
    .update(groups)
    .set({ deletedAt: null, deletedBy: null, updatedAt: now(), version: sql`${groups.version} + 1` })
    .where(eq(groups.id, g.id))
    .returning();
  return c.json({ group: await detail(c, updated[0]!) });
});

/** Arquivar é pessoal: organiza a lista de quem pediu, sem mudar o grupo, os saldos nem os avisos. */
groupRoutes.put("/:id/archive", async (c) => {
  const g = await loadGroup(c, { allowDeleted: true });
  const { archived } = await readBody(c, z.object({ archived: z.boolean() }));
  await c.var.db.update(groupMembers).set({ archivedAt: archived ? now() : null })
    .where(and(eq(groupMembers.groupId, g.id), eq(groupMembers.userId, c.var.user.id)));
  return c.json({ ok: true });
});

/* ---------- Notas do grupo ---------- */

groupRoutes.put("/:id/notes", async (c) => {
  const g = await loadGroup(c);
  const body = await readBody(c, notesSchema);
  const t = now();
  const updated = await c.var.db
    .update(groups)
    .set({
      whiteboard: body.text,
      whiteboardUpdatedAt: t,
      whiteboardUpdatedBy: c.var.user.id,
      whiteboardVersion: sql`${groups.whiteboardVersion} + 1`,
    })
    .where(and(eq(groups.id, g.id), eq(groups.whiteboardVersion, body.version)))
    .returning();
  if (updated.length === 0) {
    const atual = (await c.var.db.select().from(groups).where(eq(groups.id, g.id)))[0]!;
    // devolve o texto que ganhou, para a pessoa conciliar com o que escreveu
    return c.json(
      {
        error: "conflict",
        message: "Alguém salvou as notas enquanto você escrevia. Veja a versão nova antes de salvar.",
        notes: (await detail(c, atual)).notes,
      },
      409,
    );
  }
  return c.json({ group: await detail(c, updated[0]!) });
});

/* ---------- Link de convite do grupo ---------- */

groupRoutes.post("/:id/invite-link", async (c) => {
  const g = await loadGroup(c);
  requireCreator(c, g);
  await c.var.db.delete(accessRequests).where(and(eq(accessRequests.groupId, g.id), isNull(accessRequests.participant)));
  const updated = await c.var.db
    .update(groups)
    .set({ inviteCode: linkToken(24), inviteExpiresAt: now() + 7 * 86400000, autoJoin: c.req.query("auto") === "1" })
    .where(eq(groups.id, g.id))
    .returning();
  return c.json({ group: await detail(c, updated[0]!) });
});

groupRoutes.delete("/:id/invite-link", async (c) => {
  const g = await loadGroup(c);
  requireCreator(c, g);
  await c.var.db.delete(accessRequests).where(and(eq(accessRequests.groupId, g.id), isNull(accessRequests.participant)));
  const updated = await c.var.db.update(groups).set({ inviteCode: null, inviteExpiresAt: null, autoJoin: false }).where(eq(groups.id, g.id)).returning();
  return c.json({ group: await detail(c, updated[0]!) });
});

groupRoutes.post("/:id/closing", async (c) => {
  const g = await loadGroup(c);
  const actor = c.var.user;
  requireCreator(c, g);
  const body = await readBody(c, z.object({
    close: z.boolean(), version: z.number().int(), debts: z.array(z.object({
      from: z.string(), to: z.string(), amount: z.number().int(), currency: z.string(),
    })),
  }));
  const stale = "O grupo mudou. Confira os saldos novamente.";
  if (g.version !== body.version || body.close === (g.closedAt !== null)) fail("conflict", stale);
  const db = c.env.DB;
  const revision = "SELECT COALESCE(SUM(version),0) AS revision FROM expenses WHERE group_id = ?";
  const before = await db.prepare(revision).bind(g.id).first<number>("revision");
  const rows = await rowsOfGroup(c.var.db, g.id);
  const current = await detail(c, g, rows);
  if (!current.hasActivity && body.close) fail("invalid", "O grupo ainda não tem lançamentos.");
  if (body.close && (body.debts.length !== current.debts.length || !current.debts.every(d =>
    body.debts.some(p => p.from === d.from && p.to === d.to && p.currency === d.currency && p.amount === d.amount)))) fail("conflict", stale);
  const t = now();
  // A conferência do criador também é pessoal. Só o servidor distribui os avisos de todos.
  const allDebts = groupDebts(rows, g.simplifyByDefault);
  const recipients = body.close ? [...new Set(allDebts.map(d => d.from))] : [];
  // O feed e o fechamento são gravados no mesmo lote, com a mesma condição de concorrência.
  const guard = "id = ? AND version = ? AND deleted_at IS NULL AND (" + revision + ") = ?";
  const args = [g.id, g.version, g.id, before];
  const messages = recipients.map(id => {
    const due = allDebts.filter(d => d.from === id);
    const currency = due[0]!.currency;
    const data = { groupName: g.name, ...(due.every(d => d.currency === currency)
      ? { currency, costMinor: due.reduce((n, d) => n + d.amount, 0) } : {}) };
    return db.prepare("INSERT INTO activity (id,user_id,actor_id,kind,group_id,data,created_at) " +
      "SELECT ?,?,?,'group_closed',id,?,? FROM groups WHERE " + guard)
      .bind(newId(), id, actor.id, JSON.stringify(data), t, ...args);
  });
  const results = await db.batch([...messages, db.prepare(
    "UPDATE groups SET closed_at = ?, version = version + 1, updated_at = ? WHERE " + guard
  ).bind(body.close ? t : null, t, ...args)]);
  if (!results.at(-1)?.meta.changes) fail("conflict", stale);
  const pushRecipients = body.close ? [...new Set(allDebts.flatMap((d) => [d.from, d.to]))] : [];
  if (pushRecipients.length) {
    const send = pushActivity(c.env, c.var.db, { kind: "group_closed", actorId: actor.id, recipients: pushRecipients, groupId: g.id, data: { groupName: g.name } })
      .catch(() => console.error("Falha no aviso de fechamento"));
    const ctx = pushCtx(c);
    if (ctx.waitUntil) ctx.waitUntil(send);
    else await send;
  }
  return c.json({ group: await detail(c, await loadGroup(c)) });
});

groupRoutes.post("/:id/transfer", async c => {
  const g = await loadGroup(c);
  requireCreator(c, g);
  const { userId } = await readBody(c, z.object({ userId: z.string() }));
  const db = c.var.db;
  const valid = db.select({ id: users.id }).from(users)
    .innerJoin(groupMembers, eq(users.id, groupMembers.userId))
    .where(and(eq(users.id, userId), eq(groupMembers.groupId, g.id), isNull(users.erasedAt), eq(users.registrationStatus, "confirmed")));
  const [changed] = await db.update(groups).set({
    createdBy: userId, inviteCode: null, inviteExpiresAt: null, autoJoin: false,
    version: g.version + 1, updatedAt: now(),
  }).where(and(eq(groups.id,g.id),eq(groups.createdBy,c.var.user.id),eq(groups.version,g.version),exists(valid))).returning();
  if (!changed) fail("conflict", "Escolha um participante com conta ativa.");
  await db.delete(accessRequests).where(eq(accessRequests.groupId,g.id));
  await db.update(invites).set({ usedAt: now() }).where(and(eq(invites.groupId,g.id),isNull(invites.usedAt)));
  return c.json({ ok:true });
});

/** Inclui quem pediu acesso. Com `participant` (do convite pessoal ou da escolha de quem aprova), assume o lugar daquele contato sem conta, só neste grupo. */
export async function admit(c: Ctx, g: GroupRow, request: typeof accessRequests.$inferSelect, approver: string, participant = request.participant) {
  const db = c.var.db;
  const t = now();
  const { requester } = request;
  if (request.expiresAt <= t || await isMember(db,g.id,requester))
    fail("conflict", "Pedido vencido ou pessoa já incluída.");
  const d1 = c.env.DB;
  // A mesma condição protege a entrada e a eventual transferência do histórico.
  const guard = `EXISTS (SELECT 1 FROM access_requests a JOIN groups g ON g.id=a.group_id
    WHERE a.id=?1 AND a.group_id=?2 AND a.requester=?3 AND g.created_by=?4 AND g.deleted_at IS NULL
    AND a.expires_at>?5 AND ((a.code IS NOT NULL AND a.code=g.invite_code AND (?6 IS NULL OR EXISTS (
      SELECT 1 FROM users u JOIN group_members m ON m.user_id=u.id
      WHERE u.id=?6 AND m.group_id=g.id AND u.account_id IS NULL AND u.erased_at IS NULL))) OR EXISTS (
      SELECT 1 FROM invites i JOIN users u ON u.id=i.user_id JOIN group_members m ON m.user_id=u.id
      WHERE i.id=a.invite_id AND i.group_id=g.id AND i.user_id=a.participant AND m.group_id=g.id
      AND i.used_at IS NULL AND i.expires_at>?5 AND u.account_id IS NULL)))`;
  const args = [request.id, g.id, requester, approver, t, participant];
  if (participant && (await db.select().from(departures).where(and(eq(departures.groupId,g.id),eq(departures.userId,requester)))).length) fail("conflict","Esta conta já possui histórico no grupo.");
  const statements = [
    d1.prepare("INSERT INTO group_members(group_id,user_id,added_by,created_at) SELECT ?2,?3,?4,?5 WHERE "+guard).bind(...args),
    d1.prepare("DELETE FROM departures WHERE group_id=?2 AND user_id=?3 AND "+guard).bind(...args),
  ];
  if (participant) {
    // O contato pode ser usado em outros grupos. Só este grupo muda.
    // Tirar o contato do grupo é a última mudança protegida: depois dela a condição deixa de valer.
    statements.push(
      d1.prepare("UPDATE expenses SET split_input=replace(split_input,?6,?3),version=version+1 WHERE group_id=?2 AND id IN (SELECT expense_id FROM shares WHERE user_id=?6) AND "+guard).bind(...args),
      d1.prepare("UPDATE shares SET user_id=?3 WHERE user_id=?6 AND expense_id IN (SELECT id FROM expenses WHERE group_id=?2) AND "+guard).bind(...args),
      d1.prepare("UPDATE groups SET default_split=replace(default_split,?6,?3),version=version+1 WHERE id=?2 AND "+guard).bind(...args),
      d1.prepare("DELETE FROM group_members WHERE group_id=?2 AND user_id=?6 AND "+guard).bind(...args),
      d1.prepare(`UPDATE invites SET used_at=?1 WHERE group_id=?2 AND user_id=?4 AND used_at IS NULL
        AND EXISTS(SELECT 1 FROM group_members WHERE group_id=?2 AND user_id=?3)
        AND NOT EXISTS(SELECT 1 FROM group_members WHERE group_id=?2 AND user_id=?4)`).bind(t,g.id,requester,participant),
    );
  }
  // Uma recusa não apaga o pedido: ele ainda pode ser aprovado de outro jeito.
  statements.push(d1.prepare(`DELETE FROM access_requests WHERE (id=?1 OR (group_id=?2 AND participant=?4))
    AND EXISTS(SELECT 1 FROM group_members WHERE group_id=?2 AND user_id=?3)`).bind(request.id,g.id,requester,participant));
  const result = await d1.batch(statements);
  if (!result[0]?.meta.changes) fail("conflict", participant && !request.participant
    ? "Este lugar não está mais livre: a pessoa já entrou ou saiu do grupo. Atualize a página."
    : "O convite não é mais válido.");
  if (participant) await syncInvitedPeople(c, g.id, t);
  await recordActivity(db, { actorId: requester, kind:"group_joined", groupId:g.id,
    recipients:await memberIds(db,g.id), data:{groupName:g.name} }, pushCtx(c));
}

groupRoutes.post("/:id/requests/:requestId", async c => {
  const g = await loadGroup(c);
  requireCreator(c, g);
  const { approve, participant } = await readBody(c, z.object({ approve: z.boolean(), participant: z.string().max(64).nullish() }));
  const db = c.var.db;
  const match = and(eq(accessRequests.id,c.req.param("requestId")),eq(accessRequests.groupId,g.id));
  const [request] = await db.select().from(accessRequests).where(match);
  if (!request) fail("not_found", "Pedido indisponível.");
  if (!approve) {
    if (request.inviteId) await db.update(invites).set({usedAt:now()}).where(eq(invites.id,request.inviteId));
    await db.delete(accessRequests).where(match);
    return c.json({ ok: true });
  }
  await admit(c, g, request, c.var.user.id, request.participant ?? participant ?? null);
  return c.json({ ok: true });
});
