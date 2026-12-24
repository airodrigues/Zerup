import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { maskPhone } from "../../shared/phone";
import type { InviteInfo } from "../../shared/schemas";
import { createSession, readSession } from "../auth/session";
import { accessRequests, groups, groupMembers, invites, users, type UserRow } from "../db/schema";
import { recordActivity } from "../lib/activity";
import { pushCtx } from "../lib/push";
import { fail, type AppEnv, type Ctx } from "../lib/http";
import { newId, now, sha256Hex } from "../lib/ids";
import { orderedPair, removedBy, toMe } from "../lib/people";
import { canEnter, canReopen } from "../lib/reach";
import { admit } from "./groups";

/**
 * Quem já tem conta toma o lugar do contato que o amigo cadastrou: vira amigo e recebe as
 * despesas diretas lançadas nesse nome. Tudo no mesmo lote, condicionado ao uso do convite.
 */
async function joinContact(c: Ctx, invite: typeof invites.$inferSelect, me: UserRow): Promise<UserRow> {
  const inviter = invite.createdBy;
  const contact = invite.userId;
  if (inviter === me.id) fail("conflict", "Este convite é para outra pessoa. Compartilhe o link com ela.");
  if ((await removedBy(c.var.db, me.id)).has(inviter)) fail("conflict", "Este convite não está disponível para a sua conta.");

  const d1 = c.env.DB;
  const direct = "SELECT s.expense_id FROM shares s JOIN expenses e ON e.id = s.expense_id WHERE e.group_id IS NULL AND s.user_id = ";
  const together = await d1.prepare(`${direct} ?1 AND s.expense_id IN (${direct} ?2) LIMIT 1`).bind(contact, me.id).first();
  if (together) fail("conflict", "Sua conta e este contato aparecem na mesma despesa. Peça a quem te convidou para corrigir.");

  const t = now();
  const { userA, userB } = orderedPair(me.id, inviter);
  const mySide = userA === me.id ? "hidden_a" : "hidden_b";
  const claimed = "EXISTS (SELECT 1 FROM invites WHERE id = ?1 AND used_at = ?2)";
  const [used] = await d1.batch([
    d1.prepare(`UPDATE invites SET used_at = ?2 WHERE id = ?1 AND used_at IS NULL AND expires_at > ?2
      AND EXISTS (SELECT 1 FROM users WHERE id = ?3 AND account_id IS NULL)
      AND NOT EXISTS (SELECT 1 FROM group_members WHERE user_id = ?3)
      AND NOT EXISTS (${direct} ?3 AND s.expense_id IN (${direct} ?4))`).bind(invite.id, t, contact, me.id),
    d1.prepare(`UPDATE expenses SET split_input = replace(split_input, ?3, ?4), version = version + 1
      WHERE id IN (${direct} ?3) AND ${claimed}`).bind(invite.id, t, contact, me.id),
    d1.prepare(`UPDATE shares SET user_id = ?4 WHERE user_id = ?3 AND expense_id IN (${direct} ?3) AND ${claimed}`)
      .bind(invite.id, t, contact, me.id),
    d1.prepare(`INSERT INTO friendships (id, user_a, user_b, created_at) SELECT ?3, ?4, ?5, ?2 WHERE ${claimed}
      ON CONFLICT (user_a, user_b) DO UPDATE SET ${mySide} = 0`).bind(invite.id, t, newId(), userA, userB),
    // O contato só some da lista de quem convidou: uma mesa ao vivo em andamento com ele ainda
    // precisa fechar. O número fica livre para um novo cadastro.
    d1.prepare(`UPDATE friendships SET hidden_a = (user_a = ?4 OR hidden_a), hidden_b = (user_b = ?4 OR hidden_b)
      WHERE (user_a, user_b) IN (VALUES (?3, ?4), (?4, ?3)) AND ${claimed}`).bind(invite.id, t, contact, inviter),
    d1.prepare(`UPDATE users SET phone = NULL, registration_status = 'dummy', updated_at = ?2 WHERE id = ?3 AND ${claimed}`)
      .bind(invite.id, t, contact),
  ]);
  if (!used?.meta.changes) fail("gone", "Este link já foi usado. Peça um novo a quem te convidou.");
  return me;
}

/** Rotas públicas: quem abre o link ainda não tem sessão. */
export const inviteRoutes = new Hono<AppEnv>();

async function loadInvite(c: Ctx, token: string) {
  const rows = await c.var.db
    .select({ invite: invites, user: users })
    .from(invites)
    .innerJoin(users, eq(users.id, invites.userId))
    .where(eq(invites.tokenHash, await sha256Hex(token)))
    .limit(1);
  const row = rows[0];
  if (!row) fail("not_found", "Este link não existe.");
  if (row.invite.usedAt !== null) fail("gone", "Este link já foi usado. Peça um novo a quem te convidou.");
  if (row.invite.expiresAt <= now()) fail("gone", "Este link venceu. Peça um novo a quem te convidou.");
  if (row.invite.kind === "invite" && row.user.registrationStatus === "confirmed") {
    fail("gone", "Esta conta já foi ativada. Entre com sua conta.");
  }
  const groupId = row.invite.groupId;
  const group = groupId ? (await c.var.db.select({ name: groups.name, type: groups.groupType })
    .from(groups).innerJoin(groupMembers, eq(groupMembers.groupId, groups.id))
    .where(and(eq(groups.id, groupId), isNull(groups.deletedAt), eq(groupMembers.userId, row.user.id))).limit(1))[0] : null;
  if (groupId && !group) fail("gone", "Este convite não está mais disponível.");
  c.header("Cache-Control", "no-store");
  const direct = await (row.invite.kind === "reset" ? canReopen : canEnter)(c, row.invite.createdBy, row.user);
  if (row.invite.kind === "reset" && !direct) fail("gone", "Esta conta já tem outro jeito de entrar. Use o e-mail e o PIN ou a biometria.");
  return { ...row, group, direct };
}

inviteRoutes.get("/:token", async (c) => {
  const { invite, user, group, direct } = await loadInvite(c, c.req.param("token"));
  const inviter = (await c.var.db.select({ name: users.name }).from(users).where(eq(users.id, invite.createdBy)))[0];
  const info: InviteInfo = {
    name: user.name,
    phoneMasked: user.phone ? maskPhone(user.phone) : "",
    kind: invite.kind,
    inviterName: inviter?.name ?? "",
    groupName: group?.name ?? null,
    trip: group?.type === "trip",
    direct,
  };
  return c.json(info);
});

/** O contato vira a conta da pessoa, com tudo o que já foi lançado no nome dela. Vale uma vez. */
async function enter(c: Ctx, invite: typeof invites.$inferSelect, user: UserRow): Promise<UserRow> {
  const reopening = invite.kind === "reset";
  const d1 = c.env.DB;
  const t = now();
  const claimed = "EXISTS (SELECT 1 FROM invites WHERE id = ?1 AND used_at = ?2)";
  const run = (sql: string) => d1.prepare(sql).bind(invite.id, t, user.id);
  const [used] = await d1.batch([
    // Marca o link como usado só se ainda estiver livre: dois toques simultâneos não passam os dois.
    run(`UPDATE invites SET used_at = ?2 WHERE id = ?1 AND used_at IS NULL AND expires_at > ?2
      AND EXISTS (SELECT 1 FROM users WHERE id = ?3 AND erased_at IS NULL AND email IS NULL AND account_id IS ${reopening ? "NOT NULL" : "NULL"})`),
    // Ao reabrir, a chave Pix sai: quem recebeu o link não deve ver o documento de outra pessoa.
    run(`UPDATE users SET account_id = ?3, registration_status = 'confirmed', updated_at = ?2${reopening ? ", pix = NULL" : ""} WHERE id = ?3 AND ${claimed}`),
    run(`UPDATE invites SET used_at = ?2 WHERE user_id = ?3 AND used_at IS NULL AND ${claimed}`),
    run(`DELETE FROM access_requests WHERE participant = ?3 AND ${claimed}`),
    run(`DELETE FROM push_subscriptions WHERE user_id = ?3 AND ${claimed}`),
    run(`DELETE FROM sessions WHERE user_id = ?3 AND ${claimed}`),
  ]);
  if (!used?.meta.changes) fail("gone", "Este link já foi usado. Peça um novo a quem te convidou.");
  await createSession(c, user.id);
  return (await c.var.db.select().from(users).where(eq(users.id, user.id)))[0]!;
}

/** Quem já tem conta assume o lugar do contato no grupo. O link vem do responsável, então vale como aprovação. */
async function takeSeat(c: Ctx, invite: typeof invites.$inferSelect, groupId: string, me: UserRow) {
  const db = c.var.db;
  if ((await db.select().from(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, me.id)))).length)
    fail("conflict", "Você já faz parte deste grupo.");
  const seat = { participant: invite.userId, inviteId: invite.id, expiresAt: invite.expiresAt };
  const [request] = await db.insert(accessRequests).values({ id: newId(), groupId, requester: me.id, ...seat })
    .onConflictDoUpdate({ target: [accessRequests.groupId, accessRequests.requester], set: { ...seat, code: null } }).returning();
  const [g] = await db.select().from(groups).where(eq(groups.id, groupId));
  try {
    await admit(c, g!, request!, invite.createdBy);
  } catch (err) {
    await db.delete(accessRequests).where(eq(accessRequests.id, request!.id));
    throw err;
  }
}

inviteRoutes.post("/:token/accept", async (c) => {
  const { invite, user, direct } = await loadInvite(c, c.req.param("token"));
  const session = await readSession(c);
  const accepted = (who: string) => recordActivity(c.var.db, { actorId: who, kind: "invite_accepted", recipients: [invite.createdBy], own: false }, pushCtx(c));
  if (session && session.user.id !== user.id) {
    if (invite.kind === "reset") fail("conflict", "Este link abre a conta de outra pessoa. Saia da sua conta para usá-lo.");
    if (invite.groupId) {
      await takeSeat(c, invite, invite.groupId, session.user);
      return c.json({ user: toMe(session.user), groupId: invite.groupId });
    }
    if ((await c.var.db.select().from(groupMembers).where(eq(groupMembers.userId, user.id)).limit(1)).length)
      fail("conflict", "Peça um convite individual pelo grupo.");
    const me = await joinContact(c, invite, session.user);
    await accepted(me.id);
    return c.json({ user: toMe(me), groupId: null });
  }
  if (!direct) fail("forbidden", "Entre na sua conta, ou crie uma, para aceitar este convite.");
  const me = await enter(c, invite, user);
  if (invite.kind === "invite") await accepted(me.id);
  return c.json({ user: toMe(me), groupId: invite.groupId });
});
