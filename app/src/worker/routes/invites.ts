import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { Hono } from "hono";
import { maskPhone } from "../../shared/phone";
import { acceptInviteSchema, type InviteInfo } from "../../shared/schemas";
import { hashPassword, itersFromEnv } from "../auth/password";
import { createSession, readSession } from "../auth/session";
import { groups, groupMembers, invites, passkeys, sessions, users } from "../db/schema";
import { fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { now, sha256Hex } from "../lib/ids";
import { toMe } from "../lib/people";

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
  if (!row || row.user.isOwner) fail("not_found", "Este link não existe.");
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
  if (invite.groupId && await readSession(c)) {
    fail("conflict", "Já existe uma conta aberta. Abra o convite no aparelho da pessoa convidada ou saia da conta atual.");
  }
  const body = await readBody(c, acceptInviteSchema);
  // Sem senha, o link sozinho abre a conta: quem cadastrou a pessoa já informou nome e celular.
  const pw = body.password ? await hashPassword(body.password, itersFromEnv(c.env)) : null;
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
        ...(pw ? { passwordHash: pw.hash, passwordSalt: pw.salt, passwordIters: pw.iters } : {}),
        registrationStatus: "confirmed",
        failedLogins: 0,
        lockedUntil: null,
        ...(body.name !== undefined && invite.kind === "invite" ? { name: body.name } : {}),
        updatedAt: t,
      })
      .where(and(eq(users.id, user.id), invite.kind === "invite" ? ne(users.registrationStatus, "confirmed") : undefined))
      .returning({ id: users.id }),
    // senha nova derruba qualquer sessão antiga; entrar só pelo link não mexe nas outras
    ...(pw && invite.kind === "reset" ? [
      c.var.db.delete(sessions).where(eq(sessions.userId, user.id)),
      c.var.db.delete(passkeys).where(eq(passkeys.userId, user.id)),
    ] : []),
  ]);
  if (!activated.length) fail("gone", "Esta conta já foi ativada.");
  await createSession(c, user.id);
  const fresh = (await c.var.db.select().from(users).where(eq(users.id, user.id)))[0]!;
  return c.json({ user: toMe(fresh), groupId: invite.groupId });
});
