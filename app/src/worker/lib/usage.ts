import { sql } from "drizzle-orm";
import { counters } from "../db/schema";
import { fail, type Ctx } from "./http";
import { now, sha256Hex } from "./ids";

export async function reserve(c: Ctx, key: string, limit: number, expiresAt: number) {
  const [row] = await c.var.db
    .insert(counters)
    .values({ key, count: 1, expiresAt })
    .onConflictDoUpdate({ target: counters.key, set: { count: sql`count + 1` }, setWhere: sql`count < ${limit}` })
    .returning();
  if (!row) fail("locked", "Limite atingido. Tente novamente mais tarde.");
}
export async function throttle(c: Ctx, email: string) {
  const hour = Math.floor(now() / 3600000);
  const end = (hour + 1) * 3600000;
  const ip = c.req.header("cf-connecting-ip") || "local";
  await reserve(c, "ip:" + (await sha256Hex(hour + ip)), 60, end);
  await reserve(c, "address:" + (await sha256Hex(hour + email)), 8, end);
}

export const quotas = { mail: 1000, scan: 300, live: 500 };
export const month = () => new Date().toISOString().slice(0, 7);
export function limits(env: Env) {
  const custom = JSON.parse(env.MONTHLY_LIMITS || "{}");
  const result = { ...quotas };
  for (const key of Object.keys(quotas) as (keyof typeof quotas)[]) {
    if (Number.isSafeInteger(custom[key]) && custom[key] >= 0) result[key] = custom[key];
  }
  return result;
}
export async function meter(c: Ctx, key: keyof typeof quotas) {
  const limit = limits(c.env)[key];
  if (!limit) fail("unavailable", "Recurso temporariamente indisponível.");
  await reserve(c, month() + ":" + key, limit, now() + 95 * 86400000);
}
