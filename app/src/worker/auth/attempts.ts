import type { UserRow } from "../db/schema";
import { fail, type AppEnv } from "../lib/http";
import { now } from "../lib/ids";

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;

/** O login e a troca de credencial compartilham o limite da conta. */
export async function reserveAttempt(env: AppEnv["Bindings"], user: UserRow) {
  // A tentativa é contada antes de conferir a senha, numa única instrução: assim, várias
  // tentativas em paralelo não leem todas o contador zerado nem desfazem o bloqueio umas
  // das outras. Bloqueio vencido zera a contagem; a quinta tentativa seguida já bloqueia.
  const t = now();
  const reserved = await env.DB.prepare(
    `UPDATE users SET
       failed_logins = CASE WHEN locked_until IS NOT NULL AND locked_until <= ?1 THEN 1 ELSE failed_logins + 1 END,
       locked_until = CASE
         WHEN (CASE WHEN locked_until IS NOT NULL AND locked_until <= ?1 THEN 1 ELSE failed_logins + 1 END) >= ?2 THEN ?3
         ELSE NULL END
     WHERE id = ?4 AND (locked_until IS NULL OR locked_until <= ?1)
     RETURNING failed_logins`,
  )
    .bind(t, MAX_FAILURES, t + LOCK_MS, user.id)
    .first<{ failed_logins: number }>();
  if (!reserved) {
    fail("locked", "Muitas tentativas. Tente de novo em alguns minutos.", {
      retryAfterSeconds: Math.max(1, Math.ceil(((user.lockedUntil ?? t + LOCK_MS) - t) / 1000)),
    });
  }
}
