import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { users } from "../db/schema";
import { createSession, readSession } from "../auth/session";
import { fail, type AppEnv } from "../lib/http";
import { newId, now, randomToken, safeEqual, sha256Hex } from "../lib/ids";

export const google = new Hono<AppEnv>();
export const googleEnabled = (env: Env) =>
  !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.PUBLIC_ORIGIN?.startsWith("https://"));
const cookie = "__Host-zerup-google";
const callback = "/api/google/callback";
google.use(async (c, next) => {
  if (!googleEnabled(c.env) || new URL(c.req.url).origin !== c.env.PUBLIC_ORIGIN)
    fail("unavailable", "Google indisponível.");
  if (await readSession(c)) fail("conflict", "Saia antes de entrar em outra conta.");
  c.header("referrer-policy", "no-referrer");
  await next();
});
google.get("/", async (c) => {
  const state = randomToken();
  const verifier = randomToken();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  setCookie(c, cookie, (await sha256Hex(state)) + "." + verifier, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    maxAge: 600,
  });
  const params = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID!,
    redirect_uri: c.env.PUBLIC_ORIGIN + callback,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return c.redirect("https://accounts.google.com/o/oauth2/v2/auth?" + params);
});
google.get("/callback", async (c) => {
  const [digest, verifier] = (getCookie(c, cookie) ?? "").split(".");
  deleteCookie(c, cookie, { secure: true, path: "/" });
  const code = c.req.query("code");
  if (!code || !digest || !verifier || !safeEqual(digest, await sha256Hex(c.req.query("state") ?? "")))
    return c.redirect("/entrar?login=1&google=error");
  const reply = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: c.env.GOOGLE_CLIENT_ID!,
      client_secret: c.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: c.env.PUBLIC_ORIGIN + callback,
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
    }),
  });
  const token = z.object({ access_token: z.string().min(1) }).safeParse(await reply.json());
  if (!reply.ok || !token.success) return c.redirect("/entrar?login=1&google=error");
  const profile = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: "Bearer " + token.data.access_token },
  });
  const result = z
    .object({
      sub: z.string().min(1),
      email: z.string().email().toLowerCase(),
      email_verified: z.literal(true),
      name: z.string().optional(),
    })
    .safeParse(await profile.json());
  if (!profile.ok || !result.success) return c.redirect("/entrar?login=1&google=error");
  const { sub, email, name } = result.data;
  const db = c.var.db;
  const [existing] = await db.select().from(users).where(eq(users.googleSub, sub));
  let id = existing?.id;
  if (!id) {
    // Nunca vincular uma conta existente apenas pela coincidência de e-mail.
    const uid = newId();
    const [created] = await db
      .insert(users)
      .values({
        id: uid,
        accountId: uid,
        googleSub: sub,
        email,
        name: name?.trim().slice(0, 60) || "Zerup",
        createdAt: now(),
        updatedAt: now(),
        registrationStatus: "confirmed",
      })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (!created) return c.redirect("/entrar?login=1&google=exists");
    id = created.id;
  }
  await createSession(c, id);
  return c.redirect("/grupos");
});
