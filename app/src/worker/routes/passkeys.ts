import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { and, desc, eq, gt, isNull, lte } from "drizzle-orm";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { reserveAttempt } from "../auth/attempts";
import { requireUser } from "../auth/middleware";
import { verifyPassword } from "../auth/password";
import { createSession } from "../auth/session";
import { challenges, passkeys, sessions, users } from "../db/schema";
import { fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { now, randomToken, sha256Hex } from "../lib/ids";
import { toMe } from "../lib/people";

export const passkeyRoutes = new Hono<AppEnv>();
const lifetime = 300;
const badKey = "Não foi possível confirmar esta chave. Tente novamente ou use seu PIN ou senha.";
const base64 = z.string().min(1).max(16384).regex(/^[A-Za-z0-9_-]+$/);
const credential = z.object({
  id: base64.max(1400), rawId: base64.max(1400), type: z.literal("public-key"),
  clientExtensionResults: z.object({}).default({}),
});
const registration = credential.extend({
  response: z.object({ clientDataJSON: base64, attestationObject: base64 }),
});
const assertion = credential.extend({
  response: z.object({ clientDataJSON: base64, authenticatorData: base64, signature: base64, userHandle: base64.max(86) }),
});

function relyingParty(c: Ctx) {
  const url = new URL(c.req.url);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if ((!local && url.origin !== c.env.PASSKEY_ORIGIN) || c.req.header("origin") !== url.origin) {
    fail("forbidden", "Abra o Zerup no endereço oficial para usar a biometria.");
  }
  return { expectedOrigin: url.origin, expectedRPID: url.hostname, requireUserVerification: true };
}

// Um cookie aleatório vincula cada desafio ao navegador que o pediu. Só o hash vai ao D1.
async function issue(c: Ctx, challenge: string, sessionId: string | null) {
  const t = now();
  const token = randomToken();
  const db = c.var.db;
  await db.batch([
    db.delete(challenges).where(lte(challenges.expiresAt, t)),
    db.insert(challenges).values({ id: await sha256Hex(token), challenge, sessionId, expiresAt: t + lifetime * 1000 }),
  ]);
  setCookie(c, sessionId ? "zerup_add_key" : "zerup_login_key", token, {
    httpOnly: true, sameSite: "Strict", secure: c.req.url.startsWith("https:"),
    path: "/api/passkeys", maxAge: lifetime,
  });
}

async function consume(c: Ctx, sessionId: string | null) {
  const cookie = sessionId ? "zerup_add_key" : "zerup_login_key";
  const token = getCookie(c, cookie);
  if (!token) fail("gone", "A confirmação expirou. Tente de novo.");
  deleteCookie(c, cookie, { path: "/api/passkeys" });
  const [row] = await c.var.db.delete(challenges).where(and(
    eq(challenges.id, await sha256Hex(token)), gt(challenges.expiresAt, now()),
    sessionId ? eq(challenges.sessionId, sessionId) : isNull(challenges.sessionId),
  )).returning();
  if (!row) fail("gone", "A confirmação expirou. Tente de novo.");
  return row.challenge;
}

async function needsConfirmation(c: Ctx) {
  if (!c.var.user.passwordHash) return false;
  const [session] = await c.var.db.select({ since: sessions.createdAt }).from(sessions).where(eq(sessions.id, c.var.sessionId));
  return !session || session.since < now() - 15 * 60 * 1000;
}

passkeyRoutes.get("/", requireUser, async (c) => {
  const keys = await c.var.db.select({
    id: passkeys.id, label: passkeys.label, createdAt: passkeys.createdAt, lastUsedAt: passkeys.lastUsedAt,
  }).from(passkeys).where(eq(passkeys.userId, c.var.user.id)).orderBy(desc(passkeys.createdAt));
  return c.json({ keys, confirm: await needsConfirmation(c) });
});

passkeyRoutes.post("/register/options", requireUser, async (c) => {
  const { expectedRPID } = relyingParty(c);
  const u = c.var.user;
  if (await needsConfirmation(c)) {
    const { current } = await readBody(c, z.object({ current: z.string().max(200).optional() }));
    if (!current || !u.passwordSalt || !u.passwordIters || !u.passwordHash) fail("forbidden", "Confirme seu PIN ou senha para continuar.");
    await reserveAttempt(c.env, u);
    if (!(await verifyPassword(current, { hash: u.passwordHash, salt: u.passwordSalt, iters: u.passwordIters }))) {
      fail("forbidden", "Confira o PIN ou a senha atual.");
    }
    await c.var.db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, u.id));
  }
  const existing = await c.var.db.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.userId, u.id));
  const options = await generateRegistrationOptions({
    rpName: "Zerup", rpID: expectedRPID, userID: new Uint8Array(new TextEncoder().encode(u.id)),
    userName: u.phone ? u.name + " · " + u.phone.slice(-4) : u.name, userDisplayName: u.name,
    attestationType: "none", excludeCredentials: existing, timeout: 90000,
    authenticatorSelection: { residentKey: "required", userVerification: "required", authenticatorAttachment: "platform" },
  });
  await issue(c, options.challenge, c.var.sessionId);
  return c.json(options);
});

passkeyRoutes.post("/register/verify", requireUser, async (c) => {
  const rp = relyingParty(c);
  const expectedChallenge = await consume(c, c.var.sessionId);
  const response = await readBody(c, registration);
  const verified = await verifyRegistrationResponse({ ...rp, response, expectedChallenge }).catch(() => null);
  if (!verified?.verified || verified.registrationInfo.credential.id !== response.id) fail("invalid", badKey);
  const key = verified.registrationInfo.credential;
  const agent = c.req.header("user-agent") ?? "";
  const label = /Android/.test(agent) ? "Android" : /iPhone/.test(agent) ? "iPhone" :
    /iPad/.test(agent) ? "iPad" : /Windows/.test(agent) ? "Windows" : /Macintosh/.test(agent) ? "Mac" : "Chave de acesso";
  const added = await c.var.db.insert(passkeys).values({
    id: key.id, label, userId: c.var.user.id, publicKey: isoBase64URL.fromBuffer(key.publicKey),
    counter: key.counter, createdAt: now(),
  }).onConflictDoNothing().returning({ id: passkeys.id });
  if (!added.length) fail("conflict", "Esta chave já foi cadastrada.");
  return c.json({ ok: true });
});

passkeyRoutes.delete("/:id", requireUser, async (c) => {
  const rows = await c.var.db.delete(passkeys).where(and(
    eq(passkeys.id, c.req.param("id")), eq(passkeys.userId, c.var.user.id),
  )).returning({ id: passkeys.id });
  if (!rows.length) fail("not_found", "Chave não encontrada.");
  return c.json({ ok: true });
});

passkeyRoutes.post("/login/options", async (c) => {
  const { expectedRPID } = relyingParty(c);
  const options = await generateAuthenticationOptions({ rpID: expectedRPID, userVerification: "required", timeout: 90000 });
  await issue(c, options.challenge, null);
  return c.json(options);
});

passkeyRoutes.post("/login/verify", async (c) => {
  const rp = relyingParty(c);
  const expectedChallenge = await consume(c, null);
  const response = await readBody(c, assertion);
  const db = c.var.db;
  const [row] = await db.select({ key: passkeys, user: users }).from(passkeys)
    .innerJoin(users, eq(passkeys.userId, users.id)).where(eq(passkeys.id, response.id));
  if (!row || response.response.userHandle !== isoBase64URL.fromUTF8String(row.user.id)) fail("unauthorized", badKey);
  const { key, user } = row;
  const result = await verifyAuthenticationResponse({
    ...rp, expectedChallenge, response,
    credential: { id: key.id, publicKey: isoBase64URL.toBuffer(key.publicKey), counter: key.counter },
  }).catch(() => null);
  if (!result?.verified) fail("unauthorized", badKey);
  const updated = await db.update(passkeys).set({ lastUsedAt: now(), counter: result.authenticationInfo.newCounter })
    .where(and(eq(passkeys.id, key.id), eq(passkeys.counter, key.counter))).returning({ id: passkeys.id });
  if (!updated.length) fail("unauthorized", badKey);
  await createSession(c, user.id);
  return c.json({ user: toMe(user) });
});
