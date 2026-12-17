import { fromHex, safeEqual, toHex } from "../lib/ids";

/** O runtime do Workers recusa PBKDF2 acima de 100 mil iterações. */
export const PBKDF2_MAX_ITERS = 100_000;
/** Sem configuração, vale o que cabe no plano gratuito do Workers (10 ms de CPU por requisição). */
const DEFAULT_ITERS = 20_000;

export type PasswordRecord = { hash: string; salt: string; iters: number };

export function itersFromEnv(env: { PBKDF2_ITERS?: string }): number {
  const n = Number(env.PBKDF2_ITERS);
  if (!Number.isInteger(n) || n < 1) return DEFAULT_ITERS;
  return Math.min(n, PBKDF2_MAX_ITERS);
}

async function derive(password: string, salt: Uint8Array, iters: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iters }, key, 256);
  return toHex(new Uint8Array(bits));
}

export async function hashPassword(password: string, iters: number): Promise<PasswordRecord> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { hash: await derive(password, salt, iters), salt: toHex(salt), iters };
}

export async function verifyPassword(password: string, record: PasswordRecord): Promise<boolean> {
  const hash = await derive(password, fromHex(record.salt), record.iters);
  return safeEqual(hash, record.hash);
}
