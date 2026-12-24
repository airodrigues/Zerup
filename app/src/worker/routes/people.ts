import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { inviteMessage, whatsappLink } from "../../shared/invite-text";
import { normalizePhone } from "../../shared/phone";
import { addPersonSchema, updatePersonSchema, type InviteKind, type InviteLink, type Person } from "../../shared/schemas";
import { requireUser } from "../auth/middleware";
import { friendships, invites, users, type UserRow } from "../db/schema";
import { fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { newId, now, linkToken, sha256Hex } from "../lib/ids";
import { canReopen } from "../lib/reach";
import { areFriends, ensureFriendship, friendOf, toPerson } from "../lib/people";

const INVITE_MS = 7 * 24 * 60 * 60 * 1000;
const REOPEN_MS = 24 * 60 * 60 * 1000;

export const peopleRoutes = new Hono<AppEnv>();
peopleRoutes.use(requireUser);

/** Amigos de quem está logado. */
peopleRoutes.get("/", async (c) => {
  const me = c.var.user.id;
  const rows = await c.var.db
    .select({ user: users })
    .from(friendships)
    .innerJoin(
      users,
      or(
        and(eq(friendships.userA, me), eq(users.id, friendships.userB)),
        and(eq(friendships.userB, me), eq(users.id, friendships.userA)),
      ),
    )
    .where(friendOf(me));
  const people = rows.map((r) => toPerson(r.user)).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  return c.json({ people });
});

async function myContact(c: Ctx, phone: string): Promise<UserRow | undefined> {
  return (await c.var.db.select().from(users)
    .where(and(eq(users.phone, phone), eq(users.createdBy, c.var.user.id), eq(users.phoneLogin, false))).limit(1))[0];
}

/**
 * Adiciona alguém pelo nome e, se houver, celular. O mesmo número em qualquer
 * formato cai no mesmo contato de quem adiciona; sem número, é sempre uma pessoa nova.
 */
export async function addPersonFor(c: Ctx, body: { name: string; phone?: string | null }): Promise<{ person: Person; created: boolean }> {
  const me = c.var.user;
  let phone: string | null = null;
  if (body.phone != null && body.phone.trim() !== "") {
    phone = normalizePhone(body.phone);
    if (!phone) fail("invalid", "Celular inválido.", { field: "phone" });
    if (me.phoneLogin && phone === me.phone) fail("invalid", "Este é o seu próprio número.", { field: "phone" });
    // Só a própria agenda: dizer que outra pessoa conhece o número revelaria quem usa o Zerup.
    const existing = await myContact(c, phone);
    if (existing) {
      await ensureFriendship(c.var.db, me.id, existing.id);
      return { person: toPerson(existing), created: false };
    }
  }

  const t = now();
  const id = newId();
  await c.var.db.batch([
    c.var.db.insert(users).values({
      id,
      phone,
      name: body.name,
      registrationStatus: "dummy",
      createdBy: me.id,
      createdAt: t,
      updatedAt: t,
    }),
    c.var.db.insert(friendships).values({
      id: newId(),
      ...(me.id < id ? { userA: me.id, userB: id } : { userA: id, userB: me.id }),
      createdAt: t,
    }),
  ]);
  const created = (await c.var.db.select().from(users).where(eq(users.id, id)))[0]!;
  return { person: toPerson(created), created: true };
}

peopleRoutes.post("/", async (c) => {
  const body = await readBody(c, addPersonSchema);
  return c.json(await addPersonFor(c, body));
});

/** Convida o contato ou reabre a conta de quem entrou por um link e não tem outro jeito de voltar. */
async function friendLink(c: Ctx) {
  const me = c.var.user;
  const target = (await c.var.db.select().from(users).where(eq(users.id, c.req.param("id")!)).limit(1))[0];
  if (!target || target.id === me.id || !(await areFriends(c.var.db, me.id, target.id))) {
    fail("not_found", "Pessoa não encontrada.");
  }
  const membership = await c.env.DB.prepare("SELECT 1 FROM group_members WHERE user_id=? LIMIT 1").bind(target.id).first();
  if (membership && !target.accountId) fail("conflict","Envie o convite pelos participantes do grupo.");
  const kind = target.accountId ? "reset" : "invite";
  const url = await issueAccessLink(c, target, kind, null);
  const link: InviteLink = { url, whatsappUrl: whatsappLink(target.phone ?? "", inviteMessage(kind, me.name, url)), kind };
  return c.json(link);
}

peopleRoutes.post("/:id/invite", friendLink);

function checkIssuer(c: Ctx, target: UserRow) {
  const me = c.var.user;
  if (target.registrationStatus === "confirmed" || target.createdBy !== me.id) {
    fail("forbidden", "Peça a quem adicionou esta pessoa para enviar o link de acesso.");
  }
}

export async function issueAccessLink(c: Ctx, target: UserRow, kind: InviteKind, groupId: string | null) {
  const me = c.var.user;
  if (kind === "reset") {
    if (!(await canReopen(c, me.id, target))) fail("forbidden", "Esta pessoa já cuida do próprio acesso ao Zerup.");
  } else if (!groupId) checkIssuer(c, target);
  if ((kind === "invite" && target.accountId) || target.erasedAt) {
    fail("conflict", "O cadastro mudou. Atualize a página e tente novamente.");
  }
  const token = linkToken(32);
  const t = now();
  await c.var.db.batch([
    // um link novo aposenta os anteriores ainda não usados
    c.var.db
      .update(invites)
      .set({ usedAt: t })
      .where(and(eq(invites.userId, target.id), groupId ? eq(invites.groupId,groupId) : isNull(invites.groupId), isNull(invites.usedAt))),
    c.var.db.insert(invites).values({
      id: newId(),
      groupId,
      tokenHash: await sha256Hex(token),
      userId: target.id,
      createdBy: me.id,
      kind,
      expiresAt: t + (kind === "reset" ? REOPEN_MS : INVITE_MS),
      createdAt: t,
    }),
    c.var.db
      .update(users)
      .set({ registrationStatus: "invited", updatedAt: t })
      .where(and(eq(users.id, target.id), ne(users.registrationStatus, "confirmed"))),
  ]);

  return `${new URL(c.req.url).origin}/convite/${token}`;
}

/**
 * Corrige o nome ou o celular de alguém que ainda não criou a conta (número digitado
 * errado, celular que só se soube depois). Vale para quem adicionou a pessoa; depois que a conta existe, só a própria pessoa mexe nos seus dados.
 */
peopleRoutes.patch("/:id", async (c) => {
  const me = c.var.user;
  const target = (await c.var.db.select().from(users).where(eq(users.id, c.req.param("id"))).limit(1))[0];
  if (!target || target.id === me.id || !(await areFriends(c.var.db, me.id, target.id))) fail("not_found", "Pessoa não encontrada.");
  if (target.registrationStatus === "confirmed") fail("forbidden", "Esta pessoa já tem conta: só ela altera os próprios dados.");
  if (target.createdBy !== me.id) fail("forbidden", "Só quem adicionou esta pessoa pode corrigir os dados dela.");

  const body = await readBody(c, updatePersonSchema);
  let phone: string | null | undefined = undefined;
  if (body.phone !== undefined) {
    if (body.phone === null || body.phone.trim() === "") {
      phone = null;
    } else {
      phone = normalizePhone(body.phone);
      if (!phone) fail("invalid", "Celular inválido.", { field: "phone" });
      const taken = await myContact(c, phone);
      if (taken && taken.id !== target.id) fail("conflict", "Este celular já está em outro contato seu.", { field: "phone" });
    }
  }
  const t = now();
  const updated = await c.var.db
    .update(users)
    .set({
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(phone !== undefined ? { phone } : {}),
      updatedAt: t,
      version: sql`${users.version} + 1`,
    })
    .where(and(eq(users.id, target.id), ne(users.registrationStatus, "confirmed")))
    .returning();
  if (!updated.length) fail("conflict", "Esta pessoa já ativou a conta.");
  // número trocado: convite antigo, mandado para o número anterior, deixa de valer
  if (phone !== undefined && phone !== target.phone) {
    await c.var.db
      .update(invites)
      .set({ usedAt: t })
      .where(and(eq(invites.userId, target.id), isNull(invites.usedAt)));
  }
  return c.json({ person: toPerson(updated[0]!) });
});
