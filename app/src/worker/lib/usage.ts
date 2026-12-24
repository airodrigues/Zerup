import { eq, sql } from "drizzle-orm";
import { counters } from "../db/schema";
import { fail, type Ctx } from "./http";
import { now, sha256Hex } from "./ids";

const HOUR = 3600000;
const DAY = 24 * HOUR;

/** Soma um uso a `key`, até `limit` por janela de `windowMs`. A janela começa no primeiro uso. */
export async function reserve(
  c: Ctx,
  key: string,
  limit: number,
  windowMs: number,
  message = "Limite atingido. Tente novamente mais tarde.",
) {
  const t = now();
  const expired = sql`${counters.expiresAt} <= ${t}`;
  const [row] = await c.var.db
    .insert(counters)
    .values({ key, count: 1, expiresAt: t + windowMs })
    .onConflictDoUpdate({
      target: counters.key,
      set: {
        count: sql`CASE WHEN ${expired} THEN 1 ELSE ${counters.count} + 1 END`,
        expiresAt: sql`CASE WHEN ${expired} THEN ${t + windowMs} ELSE ${counters.expiresAt} END`,
      },
      setWhere: sql`${counters.count} < ${limit} OR ${expired}`,
    })
    .returning();
  if (row) return;
  const [full] = await c.var.db.select().from(counters).where(eq(counters.key, key));
  fail("locked", message, { retryAfterSeconds: Math.max(1, Math.ceil(((full?.expiresAt ?? t) - t) / 1000)) });
}

/** Devolve um uso que não deveria ter contado. */
export async function refund(c: Ctx, key: string) {
  await c.var.db.update(counters).set({ count: sql`max(0, ${counters.count} - 1)` }).where(eq(counters.key, key));
}

/** A rede de onde veio o pedido. Em IPv6 cada casa recebe um bloco /64 inteiro; em IPv4, um endereço. */
export function networkOf(ip = "local"): string {
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("::");
  const left = head.split(":").filter(Boolean);
  const right = tail === undefined ? [] : tail.split(":").filter(Boolean);
  const zeros = Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0");
  return [...left, ...zeros, ...right].slice(0, 4).map((part) => part.replace(/^0+(?=.)/, "")).join(":");
}

/** Pedidos de código: por rede, na hora e no dia, e por endereço de e-mail. */
export async function throttle(c: Ctx, email: string) {
  const network = await sha256Hex(networkOf(c.req.header("cf-connecting-ip")));
  await reserve(c, "ip:" + network, 20, HOUR);
  await reserve(c, "ip-day:" + network, 60, DAY);
  await reserve(c, "address:" + (await sha256Hex(email)), 8, HOUR);
}

export const quotas = { mail: 1000, scan: 300, live: 500 };
/** Parte da cota de e-mail que os cadastros não alcançam: quem já tem conta sempre recupera a senha. */
const REGISTER_SHARE = 0.8;
/** Quanto da cota do mês uma única conta pode usar. */
const PERSONAL_SHARE = 0.1;

export const month = () => new Date().toISOString().slice(0, 7);
export function limits(env: Env) {
  const custom = JSON.parse(env.MONTHLY_LIMITS || "{}");
  const result = { ...quotas };
  for (const key of Object.keys(quotas) as (keyof typeof quotas)[]) {
    if (Number.isSafeInteger(custom[key]) && custom[key] >= 0) result[key] = custom[key];
  }
  return result;
}

async function meter(c: Ctx, key: keyof typeof quotas, share = 1) {
  const limit = Math.ceil(limits(c.env)[key] * share);
  if (!limit) fail("unavailable", "Recurso temporariamente indisponível.");
  await reserve(c, month() + ":" + key, limit, 95 * DAY);
}

export const meterMail = (c: Ctx, purpose: string) => meter(c, "mail", purpose === "register" ? REGISTER_SHARE : 1);

/** Recurso com custo por uso: conta para a pessoa e para o serviço. */
export async function meterFor(c: Ctx, key: "scan" | "live") {
  const personal = Math.ceil(limits(c.env)[key] * PERSONAL_SHARE);
  if (personal) {
    await reserve(c, "personal:" + month() + ":" + key + ":" + (await sha256Hex(c.var.user.id)), personal, 32 * DAY,
      "Você atingiu o limite deste mês para este recurso.");
  }
  await meter(c, key);
}
