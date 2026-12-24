import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { pinSchema, nameSchema } from "../../shared/schemas";
import { clearAttempts } from "../auth/attempts";
import { hashPassword, itersFromEnv } from "../auth/password";
import { createSession, readSession } from "../auth/session";
import { emailCodes, users, sessions, pushSubscriptions } from "../db/schema";
import { fail, readBody, type AppEnv } from "../lib/http";
import { checkCode, INVALID_CODE, spendCode, ticketSchema } from "../lib/email-code";
import { newId, now, sha256Hex } from "../lib/ids";
import { toMe } from "../lib/people";
import { accountExistsMessage, codeMessage, mailEnabled, sendMail, sendOrFail } from "../lib/mail";
import { inBackground } from "../lib/push";
import { meterMail, throttle } from "../lib/usage";
import { googleEnabled } from "./google";

export const access = new Hono<AppEnv>();
const start = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  purpose: z.enum(["register", "reset", "link"]),
});
const finish = ticketSchema.extend({
  name: nameSchema.optional(),
  password: pinSchema.optional(),
});
access.get("/options", (c) => c.json({ demo: __ZERUP_TEST__, google: googleEnabled(c.env) }));
access.post("/code", async (c) => {
  const { email, purpose } = await readBody(c, start);
  if (__ZERUP_TEST__ && !email.endsWith(".test"))
    fail("invalid", "Use um e-mail fictício terminado em .test, como ana@zerup.test.");
  if (!__ZERUP_TEST__ && !mailEnabled(c.env)) fail("unavailable", "O envio de e-mail ainda não foi configurado.");
  const session = await readSession(c);
  if (purpose === "link" && (!session || session.user.email)) fail("forbidden", "Entre com uma conta sem e-mail.");
  await throttle(c, email);
  const db = c.var.db;
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  const id = newId();
  if (purpose === "reset" ? !existing : !!existing) {
    if (__ZERUP_TEST__ || purpose === "link")
      fail("invalid", existing ? "E-mail já cadastrado. Entre na sua conta." : "E-mail de teste não cadastrado.");
    // A tela responde igual nos dois casos. Quem pode saber é o dono do endereço.
    if (existing) {
      await meterMail(c, purpose);
      await sendOrFail(c, email, accountExistsMessage(new URL(c.req.url).origin));
    }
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
  await meterMail(c, purpose);
  await db
    .insert(emailCodes)
    .values(values)
    .onConflictDoUpdate({ target: [emailCodes.email, emailCodes.purpose], set: values });
  if (__ZERUP_TEST__) return c.json({ id, demoCode: code });
  const message = codeMessage(purpose, code);
  // Na recuperação, esperar o envio (ou mostrar a falha dele) revelaria que o endereço tem conta.
  if (purpose === "reset") inBackground(c, sendMail(c.env, email, message));
  else await sendOrFail(c, email, message);
  return c.json({ id });
});

access.post("/confirm", async (c) => {
  const body = await readBody(c, finish);
  const db = c.var.db;
  const { purpose, email, userId } = await checkCode(c, body);
  if (purpose === "link" && (await readSession(c))?.user.id !== userId) fail("forbidden", INVALID_CODE);
  if (purpose !== "link" && !body.password) fail("invalid", "Informe o novo PIN.");
  if (purpose === "register" && !body.name) fail("invalid", "Informe seu nome.");
  await spendCode(c, body.id);
  const t = now();
  if (purpose === "link") {
    const [before] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId!));
    // Quem entrou pelo link de um convite salva o PIN junto. Um PIN já criado só muda em Trocar PIN.
    const first = body.password && !before?.hash ? await hashPassword(body.password, itersFromEnv(c.env)) : null;
    const [user] = await db
      .update(users)
      .set({ email, updatedAt: t, ...(first ? { passwordHash: first.hash, passwordSalt: first.salt, passwordIters: first.iters } : {}) })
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
        .set(password)
        .where(and(eq(users.id, userId!), eq(users.email, email)))
        .returning({ id: users.id }),
      db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId!)),
      db.delete(sessions).where(eq(sessions.userId, userId!)),
    ]);
    if (!changed.length) fail("invalid", INVALID_CODE);
    await clearAttempts(c, userId!);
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
