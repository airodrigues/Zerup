import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { Hono } from "hono";
import { maskPhone } from "../../shared/phone";
import { emailPasswordSchema, nameSchema, type InviteInfo } from "../../shared/schemas";
import { hashPassword, itersFromEnv } from "../auth/password";
import { createSession, readSession } from "../auth/session";
import { accessRequests, groups, groupMembers, invites, users } from "../db/schema";
import { checkCode, INVALID_CODE, spendCode, ticketSchema } from "../lib/email-code";
import { fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { newId, now, sha256Hex } from "../lib/ids";
import { toMe } from "../lib/people";

/**
 * Quem chega sem conta confirma um e-mail. O link prova que a pessoa foi convidada, não
 * quem ela é, e o celular foi digitado por outra pessoa: nenhum dos dois vira credencial.
 */
const acceptSchema = ticketSchema.extend({ name: nameSchema, password: emailPasswordSchema });

async function verifiedAccount(c: Ctx) {
  const body = await readBody(c, acceptSchema);
  const { purpose, email } = await checkCode(c, body);
  if (purpose !== "register") fail("invalid", INVALID_CODE);
  const [taken] = await c.var.db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (taken) fail("conflict", "E-mail já cadastrado. Entre na sua conta.");
  await spendCode(c, body.id);
  const pw = await hashPassword(body.password, itersFromEnv(c.env));
  return { email, name: body.name, passwordHash: pw.hash, passwordSalt: pw.salt, passwordIters: pw.iters };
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
  if (!row || row.invite.kind !== "invite") fail("not_found", "Este link não existe.");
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
  return { ...row, group };
}

inviteRoutes.get("/:token", async (c) => {
  const { invite, user, group } = await loadInvite(c, c.req.param("token"));
  const inviter = (await c.var.db.select({ name: users.name }).from(users).where(eq(users.id, invite.createdBy)))[0];
  const info: InviteInfo = {
    name: user.name,
    phoneMasked: user.phone ? maskPhone(user.phone) : "",
    kind: invite.kind,
    inviterName: inviter?.name ?? "",
    groupName: group?.name ?? null,
    trip: group?.type === "trip",
  };
  return c.json(info);
});

inviteRoutes.post("/:token/accept", async (c) => {
  const token = c.req.param("token");
  const { invite, user } = await loadInvite(c, token);
  const session = await readSession(c);
  const db = c.var.db;
  if (invite.groupId) {
    const groupId = invite.groupId;
    const t = now();
    const [pending] = await db.select().from(accessRequests).where(eq(accessRequests.inviteId,invite.id));
    if (pending && pending.requester !== session?.user.id) fail("conflict","Este convite já aguarda aprovação.");
    let account = session?.user;
    if (account && (await db.select().from(groupMembers).where(and(eq(groupMembers.groupId, groupId),eq(groupMembers.userId, account.id)))).length)
      fail("conflict", "Você já faz parte deste grupo.");
    if (!account) {
      const id = newId();
      const created = await db.insert(users).values({ ...(await verifiedAccount(c)), id, accountId: id,
        registrationStatus: "confirmed", createdAt: t, updatedAt: t }).returning();
      account = created[0]!;
      await createSession(c, id);
    }
    await db.insert(accessRequests).values({id:newId(),groupId,requester:account.id,participant:user.id,
      inviteId:invite.id,expiresAt:invite.expiresAt}).onConflictDoUpdate({
        target:[accessRequests.groupId,accessRequests.requester],
        set:{participant:user.id,inviteId:invite.id,expiresAt:invite.expiresAt,code:null},
      });
    return c.json({ user: toMe(account), groupId, pending:true },202);
  }
  if (session) fail("conflict","Saia da conta atual antes de aceitar.");
  if ((await db.select().from(groupMembers).where(eq(groupMembers.userId,user.id)).limit(1)).length)
    fail("conflict","Peça um convite individual pelo grupo.");
  const profile = await verifiedAccount(c);
  const t = now();

  // Marca o link como usado só se ainda estiver livre: dois aceites simultâneos não passam os dois.
  const claimed = await c.var.db
    .update(invites)
    .set({ usedAt: t })
    .where(and(eq(invites.id, invite.id), isNull(invites.usedAt), gt(invites.expiresAt, t)))
    .returning({ id: invites.id });
  if (claimed.length === 0) fail("gone", "Este link já foi usado. Peça um novo a quem te convidou.");

  const [activated] = await c.var.db.batch([
    c.var.db
      .update(users)
      .set({
        ...profile,
        accountId: user.id,
        registrationStatus: "confirmed",
        updatedAt: t,
      })
      .where(and(eq(users.id, user.id), invite.kind === "invite" ? ne(users.registrationStatus, "confirmed") : undefined))
      .returning({ id: users.id }),
  ]);
  if (!activated.length) fail("gone", "Esta conta já foi ativada.");
  await createSession(c, user.id);
  const fresh = (await c.var.db.select().from(users).where(eq(users.id, user.id)))[0]!;
  return c.json({ user: toMe(fresh), groupId: invite.groupId });
});
