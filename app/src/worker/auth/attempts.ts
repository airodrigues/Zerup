import { inArray } from "drizzle-orm";
import { counters } from "../db/schema";
import type { Ctx } from "../lib/http";
import { sha256Hex } from "../lib/ids";
import { networkOf, refund, reserve } from "../lib/usage";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const TOO_MANY = "Muitas tentativas. Tente mais tarde ou recupere o PIN por e-mail.";

/**
 * Três limites: a mesma rede na mesma conta (quem erra não tranca o dono, que está em
 * outra rede), a mesma rede em contas variadas e todas as redes juntas na mesma conta.
 * Um PIN tem só 10 mil combinações: o que o protege é a conta aceitar dez erros por dia.
 * Recuperar o PIN por e-mail ou entrar com a biometria não dependem desse limite.
 */
async function keys(c: Ctx, subject: string) {
  const network = networkOf(c.req.header("cf-connecting-ip"));
  return {
    pair: "login:" + (await sha256Hex(subject + "|" + network)),
    network: "login-net:" + (await sha256Hex(network)),
    account: "login-all:" + (await sha256Hex(subject)),
  };
}

/**
 * Conta a tentativa antes de conferir a senha: em paralelo, nenhuma passa do limite.
 * `subject` é o id da conta ou, se ela não existe, o que foi digitado. O limite é igual
 * nos dois casos, para o bloqueio não revelar quem tem cadastro.
 */
export async function reserveAttempt(c: Ctx, subject: string): Promise<void> {
  const k = await keys(c, subject);
  await reserve(c, k.pair, 5, 15 * MINUTE, TOO_MANY);
  await reserve(c, k.network, 30, 60 * MINUTE, TOO_MANY);
  await reserve(c, k.account, 10, DAY, TOO_MANY);
}

/** Senha certa: zera as tentativas da conta e não gasta o limite da rede. */
export async function clearAttempts(c: Ctx, subject: string): Promise<void> {
  const k = await keys(c, subject);
  await c.var.db.delete(counters).where(inArray(counters.key, [k.pair, k.account]));
  await refund(c, k.network);
}
