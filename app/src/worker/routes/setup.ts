import { and, eq, exists, gt, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { normalizePhone } from "../../shared/phone";
import { ownerRecoverySchema, setupSchema } from "../../shared/schemas";
import { hashPassword, itersFromEnv } from "../auth/password";
import { createSession, destroyUserSessions } from "../auth/session";
import { invites, passkeys, sessions, users } from "../db/schema";
import { fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { newId, now, safeEqual, sha256Hex } from "../lib/ids";
import { toMe } from "../lib/people";

/**
 * Instalação: cria a conta do dono uma única vez. Protegida por SETUP_TOKEN
 * para que, numa URL pública, ninguém crie o dono antes de quem instalou.
 */
export const setupRoutes = new Hono<AppEnv>();

async function findOwner(c: Ctx) {
  const rows = await c.var.db.select().from(users).where(eq(users.isOwner, true)).limit(1);
  return rows[0] ?? null;
}

function checkToken(c: Ctx, token: string): void {
  const expected = c.env.SETUP_TOKEN;
  if (!expected || !safeEqual(token, expected)) fail("forbidden", "Código de instalação incorreto.");
}

setupRoutes.get("/status", async (c) => {
  return c.json({ needsSetup: (await findOwner(c)) === null });
});

/** O código temporário é emitido pelo operador com acesso ao D1 e nunca via rota pública. */
setupRoutes.post("/admin", async (c) => {
  const body = await readBody(c, ownerRecoverySchema);
  const db = c.var.db;
  const digest = await sha256Hex("zerup-admin:" + body.code);
  const invalid = "Confira o celular e o código. Ele pode ter vencido ou já ter sido usado.";
  const phone = normalizePhone(body.phone);
  const [owner] = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.isOwner, true), eq(users.phone, phone ?? ""))).limit(1);
  const valid = (id: string, time: number) => and(
    eq(invites.tokenHash, digest), eq(invites.kind, "reset"), eq(invites.userId, id),
    eq(invites.createdBy, id), isNull(invites.groupId), isNull(invites.usedAt), gt(invites.expiresAt, time),
  );
  const [code] = await db.select({ id: invites.id }).from(invites).where(valid(owner?.id ?? "", now())).limit(1);
  if (!owner || !phone || !code) fail("forbidden", invalid);
  const pw = await hashPassword(body.password, itersFromEnv(c.env));
  const t = now();
  // A troca, a revogação das sessões e o consumo do código são uma única transação.
  const unused = exists(db.select({ id: invites.id }).from(invites).where(valid(owner.id, t)));
  const [changed] = await db.batch([
    db.update(users).set({
      passwordHash: pw.hash, passwordSalt: pw.salt, passwordIters: pw.iters,
      failedLogins: 0, lockedUntil: null, updatedAt: t,
    }).where(and(eq(users.id, owner.id), eq(users.isOwner, true), eq(users.phone, phone), unused)).returning({ id: users.id }),
    db.delete(sessions).where(and(eq(sessions.userId, owner.id), unused)),
    db.delete(passkeys).where(and(eq(passkeys.userId, owner.id), unused)),
    db.update(invites).set({ usedAt: t }).where(valid(owner.id, t)),
  ]);
  if (!changed.length) fail("forbidden", invalid);
  return c.json({ ok: true });
});

setupRoutes.post("/", async (c) => {
  const body = await readBody(c, setupSchema);
  checkToken(c, body.token);
  if (await findOwner(c)) fail("forbidden", "O Zerup já foi instalado.");
  const phone = normalizePhone(body.phone);
  if (!phone) fail("invalid", "Celular inválido.", { field: "phone" });

  const pw = await hashPassword(body.password, itersFromEnv(c.env));
  const t = now();
  const id = newId();
  await c.var.db.insert(users).values({
    id,
    phone,
    name: body.name,
    passwordHash: pw.hash,
    passwordSalt: pw.salt,
    passwordIters: pw.iters,
    registrationStatus: "confirmed",
    isOwner: true,
    createdAt: t,
    updatedAt: t,
  });
  await createSession(c, id);
  const created = (await c.var.db.select().from(users).where(eq(users.id, id)))[0]!;
  return c.json({ user: toMe(created) });
});

/** Saída de emergência: o dono esqueceu a senha. Exige o mesmo código da instalação. */
setupRoutes.post("/recover", async (c) => {
  const body = await readBody(c, setupSchema.pick({ token: true, password: true }));
  checkToken(c, body.token);
  const owner = await findOwner(c);
  if (!owner) fail("not_found", "O Zerup ainda não foi instalado.");
  const pw = await hashPassword(body.password, itersFromEnv(c.env));
  await c.var.db
    .update(users)
    .set({
      passwordHash: pw.hash,
      passwordSalt: pw.salt,
      passwordIters: pw.iters,
      failedLogins: 0,
      lockedUntil: null,
      updatedAt: now(),
    })
    .where(eq(users.id, owner.id));
  await destroyUserSessions(c, owner.id);
  await c.var.db.delete(passkeys).where(eq(passkeys.userId, owner.id));
  await createSession(c, owner.id);
  return c.json({ user: toMe(owner) });
});
