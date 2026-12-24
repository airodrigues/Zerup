import { and, eq, gt, ne } from "drizzle-orm";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { sessions, users, type UserRow } from "../db/schema";
import { type Ctx } from "../lib/http";
import { now, randomToken, sha256Hex } from "../lib/ids";

export const SESSION_COOKIE = "zerup_session";
/** Uso em família: ninguém quer redigitar a senha todo mês. */
const SESSION_MS = 180 * 24 * 60 * 60 * 1000;

export async function createSession(c: Ctx, userId: string): Promise<void> {
  const token = randomToken();
  const t = now();
  await c.var.db.insert(sessions).values({
    id: await sha256Hex(token),
    userId,
    createdAt: t,
    expiresAt: t + SESSION_MS,
  });
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    secure: new URL(c.req.url).protocol === "https:",
    maxAge: Math.floor(SESSION_MS / 1000),
  });
}

export async function readSession(c: Ctx): Promise<{ user: UserRow; sessionId: string } | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const sessionId = await sha256Hex(token);
  const rows = await c.var.db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, now())))
    .limit(1);
  const row = rows[0];
  return row?.user.accountId ? { user: row.user, sessionId } : null;
}

export async function destroySession(c: Ctx, sessionId: string): Promise<void> {
  await c.var.db.delete(sessions).where(eq(sessions.id, sessionId));
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

/** Derruba as sessões de uma pessoa; `keep` preserva a sessão atual numa troca de senha. */
export async function destroyUserSessions(c: Ctx, userId: string, keep?: string): Promise<void> {
  const where = keep ? and(eq(sessions.userId, userId), ne(sessions.id, keep)) : eq(sessions.userId, userId);
  await c.var.db.delete(sessions).where(where);
}
