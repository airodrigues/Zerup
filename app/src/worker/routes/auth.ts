import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { normalizePhone } from "../../shared/phone";
import { loginSchema } from "../../shared/schemas";
import { hashPassword, itersFromEnv, verifyPassword } from "../auth/password";
import { createSession, destroySession, readSession } from "../auth/session";
import { pushSubscriptions, users } from "../db/schema";
import { fail, readBody, type AppEnv } from "../lib/http";
import { clearAttempts, reserveAttempt } from "../auth/attempts";
import { toMe } from "../lib/people";

const BAD_CREDENTIALS = "Confira o e-mail ou celular e a senha ou o PIN.";

export const authRoutes = new Hono<AppEnv>();

authRoutes.post("/login", async (c) => {
  const body = await readBody(c, loginSchema);
  const phone = normalizePhone(body.phone);
  const match = body.phone.includes("@") ? eq(users.email,body.phone.toLowerCase()) : phone ? and(eq(users.phone,phone),eq(users.phoneLogin,true)) : null;
  const user = match ? (await c.var.db.select().from(users).where(match).limit(1))[0] : undefined;

  const subject = user?.accountId ? user.id : (phone ?? body.phone.toLowerCase());
  await reserveAttempt(c, subject);

  if (!user?.accountId || !user.passwordHash || !user.passwordSalt || !user.passwordIters) {
    // Gasta o mesmo que uma verificação real, para o tempo de resposta não revelar se o número existe.
    await hashPassword(body.password, itersFromEnv(c.env));
    fail("unauthorized", BAD_CREDENTIALS);
  }

  const ok = await verifyPassword(body.password, {
    hash: user.passwordHash,
    salt: user.passwordSalt,
    iters: user.passwordIters,
  });
  if (!ok) fail("unauthorized", BAD_CREDENTIALS);

  // Se o custo configurado mudou desde que esta senha foi gravada (por exemplo, ao passar para
  // o plano pago e subir PBKDF2_ITERS), este é o único momento em que dá para regravar: a senha
  // em texto só existe aqui, durante o login.
  const wanted = itersFromEnv(c.env);
  const rehash = user.passwordIters !== wanted ? await hashPassword(body.password, wanted) : null;
  if (rehash) {
    await c.var.db
      .update(users)
      .set({ passwordHash: rehash.hash, passwordSalt: rehash.salt, passwordIters: rehash.iters })
      .where(eq(users.id, user.id));
  }
  await clearAttempts(c, subject);
  await createSession(c, user.id);
  return c.json({ user: toMe(user) });
});

authRoutes.post("/logout", async (c) => {
  const session = await readSession(c);
  if (session) {
    // o aparelho de quem saiu para de receber notificação da conta
    await c.var.db.delete(pushSubscriptions).where(eq(pushSubscriptions.sessionId, session.sessionId));
    await destroySession(c, session.sessionId);
  }
  return c.json({ ok: true });
});
