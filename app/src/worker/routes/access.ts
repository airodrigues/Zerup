import { and, eq, gt, lt, sql, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { nameSchema } from "../../shared/schemas";
import { hashPassword, itersFromEnv } from "../auth/password";
import { createSession, readSession } from "../auth/session";
import { emailCodes, users, sessions, pushSubscriptions } from "../db/schema";
import { fail, readBody, type AppEnv } from "../lib/http";
import { newId, now, sha256Hex, safeEqual } from "../lib/ids";
import { toMe } from "../lib/people";
import { meter, throttle } from "../lib/usage";
import { googleEnabled } from "./google";

export const access = new Hono<AppEnv>();
const start = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  purpose: z.enum(["register", "reset", "link"]),
});
const finish = z.object({
  id: z.string().uuid(),
  code: z.string().regex(/^\d{8}$/),
  name: nameSchema.optional(),
  password: z.string().min(10).max(200).optional(),
});
const invalid = "Código inválido ou vencido. Solicite outro código se precisar.";
access.get("/options", (c) => c.json({ demo: __ZERUP_TEST__, google: googleEnabled(c.env) }));
access.post("/code", async (c) => {
  const { email, purpose } = await readBody(c, start);
  if (__ZERUP_TEST__ && !email.endsWith(".test"))
    fail("invalid", "Use um e-mail fictício terminado em .test, como ana@zerup.test.");
  if (!__ZERUP_TEST__ && !c.env.MAILER) fail("unavailable", "O envio de e-mail ainda não foi configurado.");
  const session = await readSession(c);
  if (purpose === "link" && (!session || session.user.email)) fail("forbidden", "Entre com uma conta sem e-mail.");
  await throttle(c, email);
  const db = c.var.db;
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  const id = newId();
  if (purpose === "reset" ? !existing : !!existing) {
    if (__ZERUP_TEST__ || purpose === "link")
      fail("invalid", existing ? "E-mail já cadastrado. Entre na sua conta." : "E-mail de teste não cadastrado.");
    return c.json({ id });
  }
  const code = (crypto.getRandomValues(new Uint32Array(1))[0]! % 100000000).toString().padStart(8, "0");
  const userId = purpose === "link" ? session!.user.id : (existing?.id ?? null);
  const values = {
    id,
    email,
    purpose,
    userId,
    digest: await sha256Hex(id + code),
    expiresAt: now() + 600000,
    tries: 0,
  };
  await meter(c, "mail");
  await db
    .insert(emailCodes)
    .values(values)
    .onConflictDoUpdate({ target: [emailCodes.email, emailCodes.purpose], set: values });
  if (__ZERUP_TEST__) return c.json({ id, demoCode: code });
  const res = await c.env.MAILER!.fetch("https://mailer.internal/code", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      code,
      purpose,
      minutes: 10,
      language: c.req.header("accept-language")?.startsWith("en") ? "en" : "pt",
    }),
  });
  if (!res.ok) fail("unavailable", "Não foi possível enviar o e-mail.");
  return c.json({ id });
});

access.post("/confirm", async (c) => {
  const body = await readBody(c, finish);
  const db = c.var.db;
  const [ticket] = await db
    .update(emailCodes)
    .set({ tries: sql`tries+1` })
    .where(and(eq(emailCodes.id, body.id), gt(emailCodes.expiresAt, now()), lt(emailCodes.tries, 5)))
    .returning();
  if (!ticket || !safeEqual(ticket.digest, await sha256Hex(body.id + body.code))) fail("invalid", invalid);
  const { purpose, email, userId } = ticket;
  if (purpose === "link" && (await readSession(c))?.user.id !== userId) fail("forbidden", invalid);
  if (purpose !== "link" && !body.password) fail("invalid", "Informe a nova senha.");
  if (purpose === "register" && !body.name) fail("invalid", "Informe seu nome.");
  const used = await db
    .delete(emailCodes)
    .where(and(eq(emailCodes.id, body.id), gt(emailCodes.expiresAt, now())))
    .returning();
  if (!used.length) fail("invalid", invalid);
  const t = now();
  if (purpose === "link") {
    const [user] = await db
      .update(users)
      .set({ email, updatedAt: t })
      .where(and(eq(users.id, userId!), isNull(users.email), isNull(users.erasedAt)))
      .returning();
    if (!user) fail("conflict", "Conta alterada. Tente novamente.");
    return c.json({ user: toMe(user) });
  }
  const pw = await hashPassword(body.password!, itersFromEnv(c.env));
  const password = { passwordHash: pw.hash, passwordSalt: pw.salt, passwordIters: pw.iters, updatedAt: t };
  if (purpose === "reset") {
    const [changed] = await db.batch([
      db
        .update(users)
        .set({ ...password, failedLogins: 0, lockedUntil: null })
        .where(and(eq(users.id, userId!), eq(users.email, email)))
        .returning({ id: users.id }),
      db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId!)),
      db.delete(sessions).where(eq(sessions.userId, userId!)),
    ]);
    if (!changed.length) fail("invalid", invalid);
    return c.json({ reset: true });
  }
  const id = newId();
  const [user] = await db
    .insert(users)
    .values({
      id,
      accountId: id,
      email,
      name: body.name!,
      registrationStatus: "confirmed",
      createdAt: t,
      ...password,
    })
    .onConflictDoNothing()
    .returning();
  if (!user) fail("conflict", "E-mail já cadastrado. Entre na sua conta.");
  await createSession(c, id);
  return c.json({ user: toMe(user) });
});
