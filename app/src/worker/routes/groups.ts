import { z } from "zod";
import { pixCode, pixSchema } from "../../shared/pix";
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
import { addPersonFor, checkIssuer, issueAccessLink } from "./people";
import { splitUserIds, type SplitInput } from "../../shared/split";
import { parseWhatsappGroupLink } from "../../shared/whatsapp";
import { requireUser } from "../auth/middleware";
import { expenses, friendships, groupMembers, groups, invites, shares, users, type GroupRow, type UserRow } from "../db/schema";
import { canAdminGroups, fail, readBody, type AppEnv, type Ctx } from "../lib/http";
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
import { areFriends, orderedPair } from "../lib/people";

export const groupRoutes = new Hono<AppEnv>();
groupRoutes.use(requireUser);

function summary(g: GroupRow, memberCount: number, memberNames: string[], myBalances: GroupSummary["myBalances"]): GroupSummary {
  return {
    id: g.id,
    name: g.name,
    groupType: g.groupType,
    memberCount,
    memberNames,
    myBalances,
    deletedAt: g.deletedAt,
    version: g.version,
  };
}

/** O acesso administrativo é independente da participação no rateio. */
async function loadGroup(c: Ctx, opts: { allowDeleted?: boolean } = {}): Promise<GroupRow> {
  const id = c.req.param("id") ?? "";
  const g = (await c.var.db.select().from(groups).where(eq(groups.id, id)).limit(1))[0];
  if (!g || (!canAdminGroups(c) && !(await isMember(c.var.db, id, c.var.user.id)))) fail("not_found", "Grupo não encontrado.");
  if (g.deletedAt !== null && !opts.allowDeleted) fail("gone", "Este grupo foi excluído.");
  return g;
}

/** Quem divide grupo vira amigo: é assim que o saldo entre os dois aparece na lista de amigos. */
function friendshipInserts(c: Ctx, newcomer: string, others: string[]) {
  const t = now();
  return others
    .filter((o) => o !== newcomer)
    .map((o) =>
      c.var.db
        .insert(friendships)
        .values({ id: newId(), ...orderedPair(newcomer, o), createdAt: t })
        .onConflictDoNothing(),
    );
}

async function detail(c: Ctx, g: GroupRow, rowsForClosing?: Awaited<ReturnType<typeof rowsOfGroup>>): Promise<GroupDetail> {
  const db = c.var.db;
  const ids = await memberIds(db, g.id);
  const observer = !ids.includes(c.var.user.id);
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
  const outros = people
    .filter((p) => ids.includes(p.id) && p.id !== c.var.user.id)
    .map((p) => p.name)
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  return {
    ...summary(g, ids.length, outros, toMoney(nets.get(c.var.user.id) ?? new Map())),
    closedAt: g.closedAt,
    observer,
    hasPending: debts.length > 0,
    canClose: g.createdBy === c.var.user.id || c.var.user.isOwner,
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
    inviteCode: g.inviteCode,
    defaultSplit,
    members: people.filter((p) => ids.includes(p.id)).map((p) => ({
      ...p, balances: toMoney(nets.get(p.id) ?? new Map()), hasActivity: involved.has(p.id),
    })),
    debts: c.var.user.isOwner ? debts : debts.filter(d => d.from === c.var.user.id || d.to === c.var.user.id),
  };
}

groupRoutes.get("/", async (c) => {
  const db = c.var.db;
  const me = c.var.user.id;
  const rows = await db
    .select({ group: groups, member: groupMembers.userId })
    .from(groups)
    .leftJoin(groupMembers, and(eq(groupMembers.groupId, groups.id), eq(groupMembers.userId, me)))
    .where(canAdminGroups(c) ? undefined : eq(groupMembers.userId, me))
    .orderBy(desc(groups.updatedAt));
  // A lista da administração pode ultrapassar o limite de parâmetros do D1.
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

  const toSummary = (r: typeof rows[number]) => summary(r.group, counts.get(r.group.id) ?? 0, names.get(r.group.id) ?? [], toMoney(myNets.get(r.group.id) ?? new Map()));
  const all = rows.filter(r => r.member).map(toSummary);
  const observing = rows.filter(r => !r.member).map(toSummary);
  return c.json({ observing, groups: all.filter((g) => g.deletedAt === null), deleted: all.filter((g) => g.deletedAt !== null) });
});

groupRoutes.post("/", async (c) => {
  const body = await readBody(c, createGroupSchema);
  const db = c.var.db;
  const me = c.var.user.id;
  const others = [...new Set(body.memberIds)].filter((id) => id !== me);
  for (const id of others) {
    if (!(await areFriends(db, me, id))) fail("invalid", "Só dá para colocar no grupo quem está na sua lista de amigos.");
  }
  const t = now();
  const id = newId();
  const members = [me, ...others];
  const pairs: { a: string; b: string }[] = [];
  for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) pairs.push({ a: members[i]!, b: members[j]! });

  await db.batch([
    db.insert(groups).values({ id, name: body.name, groupType: body.groupType, simplifyByDefault: true, createdBy: me, createdAt: t, updatedAt: t }),
    ...members.map((userId) => db.insert(groupMembers).values({ groupId: id, userId, addedBy: me, createdAt: t })),
    ...pairs.map((p) =>
      db
        .insert(friendships)
        .values({ id: newId(), ...orderedPair(p.a, p.b), createdAt: t })
        .onConflictDoNothing(),
    ),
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
  const body = await readBody(c, addMemberSchema);
  const joining = body.personId === c.var.user.id && canAdminGroups(c);
  await includeMember(c, g, joining ? c.var.user : await groupFriend(c, body.personId));
  return c.json({ group: await detail(c, g) });
});

async function groupFriend(c: Ctx, personId: string) {
  const db = c.var.db;
  const me = c.var.user.id;
  const target = (await db.select().from(users).where(eq(users.id, personId)).limit(1))[0];
  if (!target || target.id === me || !(await areFriends(db, me, target.id))) fail("not_found", "Pessoa não encontrada na sua lista de amigos.");
  return target;
}

async function includeMember(c: Ctx, g: GroupRow, target: UserRow) {
  const db = c.var.db;
  const me = c.var.user.id;
  const current = await memberIds(db, g.id);
  if (!current.includes(target.id)) {
    const t = now();
    await db.batch([
      db.insert(groupMembers).values({ groupId: g.id, userId: target.id, addedBy: me, createdAt: t }),
      db.update(groups).set({ updatedAt: t }).where(eq(groups.id, g.id)),
      ...friendshipInserts(c, target.id, current),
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
  const body = await readBody(c, personalInviteSchema);
  if ("phone" in body && !normalizePhone(body.phone)) fail("invalid", "Informe um celular válido.");
  const id = "personId" in body ? body.personId : (await addPersonFor(c, body)).person.id;
  const target = canAdminGroups(c) && await isMember(c.var.db, g.id, id)
    ? (await c.var.db.select().from(users).where(eq(users.id, id)))[0]
    : await groupFriend(c, id);
  if (!target || target.id === c.var.user.id || !target.phone) fail("invalid", "Informe o celular desta pessoa para enviar o convite.");
  const first = target.registrationStatus !== "confirmed";
  if (first) checkIssuer(c, target);
  await includeMember(c, g, target);
  // O cadastro já ativo só recebe o endereço do grupo, sem credencial de acesso.
  const url = first ? await issueAccessLink(c, target, "invite", g.id)
    : new URL("/grupos/" + g.id, c.req.url).href;
  const result: PersonalInvite = {
    person: { id, name: target.name, phone: target.phone, registrationStatus: first ? "invited" : "confirmed" },
    kind: first ? "invite" : "member",
    url,
    whatsappUrl: whatsappLink(target.phone, personalMessage(c.var.user.name, g.name, url, first)),
  };
  c.header("Cache-Control", "no-store");
  return c.json(result);
});

groupRoutes.delete("/:id/personal-invites/:personId", async (c) => {
  const g = await loadGroup(c);
  const db = c.var.db;
  const id = c.req.param("personId");
  const t = now();
  // Revogar mantém a participação e as despesas já lançadas.
  const revoked = await db.update(invites).set({ usedAt: t }).where(and(
    eq(invites.groupId, g.id), eq(invites.userId, id), eq(invites.kind, "invite"),
    c.var.user.isOwner ? undefined : eq(invites.createdBy, c.var.user.id),
    isNull(invites.usedAt), gt(invites.expiresAt, t),
  )).returning({ id: invites.id });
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
    db.delete(groupMembers).where(and(member, exists(others), notExists(activity),
      exists(db.select({ id: groups.id }).from(groups).where(and(eq(groups.id, g.id), isNull(groups.deletedAt)))),
    )).returning({ id: groupMembers.userId }),
    db.update(groups).set({
      defaultSplit: sql`case when instr(${groups.defaultSplit}, ${userId}) > 0 then null else ${groups.defaultSplit} end`,
      updatedAt: t, version: sql`${groups.version} + 1`,
    }).where(and(eq(groups.id, g.id), removed)).returning(),
    db.update(invites).set({ usedAt: t }).where(and(removed, eq(invites.groupId, g.id), isNull(invites.usedAt),
      or(eq(invites.userId, userId), eq(invites.createdBy, userId)))),
    syncInvitedPeople(c, g.id, t),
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
  const updated = await c.var.db
    .update(groups)
    .set({ deletedAt: null, deletedBy: null, updatedAt: now(), version: sql`${groups.version} + 1` })
    .where(eq(groups.id, g.id))
    .returning();
  return c.json({ group: await detail(c, updated[0]!) });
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
  const updated = await c.var.db
    .update(groups)
    .set({ inviteCode: linkToken(12) })
    .where(eq(groups.id, g.id))
    .returning();
  return c.json({ group: await detail(c, updated[0]!) });
});

groupRoutes.delete("/:id/invite-link", async (c) => {
  const g = await loadGroup(c);
  const updated = await c.var.db.update(groups).set({ inviteCode: null }).where(eq(groups.id, g.id)).returning();
  return c.json({ group: await detail(c, updated[0]!) });
});

// Só os dois participantes de um acerto em aberto podem consultar o Pix.
groupRoutes.post("/:id/pix", async (c) => {
  const g = await loadGroup(c);
  const body = await readBody(c, z.object({ from: z.string(), to: z.string(), amount: z.number().int().positive() }));
  if (g.closedAt === null || ![body.from, body.to].includes(c.var.user.id)) fail("forbidden", "Pix indisponível.");
  const debts = groupDebts(await rowsOfGroup(c.var.db, g.id), g.simplifyByDefault);
  if (!debts.some(d => d.currency === "BRL" && d.from === body.from && d.to === body.to && d.amount === body.amount)) {
    fail("conflict", "O saldo mudou. Atualize os acertos.");
  }
  const [receiver] = await c.var.db.select({ name: users.name, pix: users.pix }).from(users).where(eq(users.id, body.to));
  c.header("Cache-Control", "no-store");
  if (!receiver?.pix) return c.json(null);
  const pix = pixSchema.parse(JSON.parse(receiver.pix));
  return c.json({ key: pix.key, code: pixCode(pix, receiver.name, body.amount) });
});

groupRoutes.post("/:id/closing", async (c) => {
  const g = await loadGroup(c);
  const actor = c.var.user;
  if (g.createdBy !== actor.id && !actor.isOwner) fail("forbidden", "Só quem criou o grupo ou administra o Zerup pode fazer isso.");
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
