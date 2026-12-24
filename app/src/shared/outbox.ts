import type { ExpenseInput } from "./schemas";

/**
 * Fila de despesas lançadas sem conexão. Cada despesa já leva o `guid` criado no
 * formulário, então reenviar é seguro: a API reconhece e não duplica.
 * O armazenamento e o envio são injetados, para a regra poder ser testada sem navegador.
 */

/** `error` marca a despesa que a API recusou: ela espera a decisão da pessoa e não é reenviada sozinha. */
export type Pending = { guid: string; body: ExpenseInput; queuedAt: number; error?: string };

export type OutboxStore = {
  read(): Promise<Pending[]>;
  write(items: Pending[]): Promise<void>;
};

/** O que o envio pode responder: foi, sem rede (tenta depois) ou recusado, com o motivo. */
export type SendResult = "sent" | "offline" | { rejected: string };

export async function enqueue(store: OutboxStore, body: ExpenseInput, now = Date.now()): Promise<number> {
  const items = await store.read();
  if (!items.some((p) => p.guid === body.guid)) items.push({ guid: body.guid, body, queuedAt: now });
  await store.write(items);
  return items.length;
}

/** Devolve ao envio automático uma despesa que tinha sido recusada. */
export async function retry(store: OutboxStore, guid: string): Promise<void> {
  await store.write((await store.read()).map((p) => (p.guid === guid ? { guid, body: p.body, queuedAt: p.queuedAt } : p)));
}

/** Tira uma despesa da fila sem enviar. Só acontece a pedido da pessoa. */
export async function discard(store: OutboxStore, guid: string): Promise<void> {
  await store.write((await store.read()).filter((p) => p.guid !== guid));
}

/**
 * Tenta enviar tudo, na ordem em que foi lançado. Para na primeira falha de rede,
 * mantendo o resto na fila. O que a API recusou continua guardado, com o motivo, até a
 * pessoa tentar de novo ou descartar. `left` conta só o que ainda espera envio.
 */
export async function flush(
  store: OutboxStore,
  send: (body: ExpenseInput) => Promise<SendResult>,
): Promise<{ sent: number; rejected: Pending[]; left: number }> {
  const items = (await store.read()).filter((p) => !p.error);
  const rejected: Pending[] = [];
  const done = new Set<string>();
  let sent = 0;
  for (const item of items) {
    const result = await send(item.body);
    if (result === "offline") break;
    if (result === "sent") {
      done.add(item.guid);
      sent++;
    } else rejected.push({ ...item, error: result.rejected });
  }
  // Relê antes de gravar: uma despesa pode ter entrado na fila durante o envio, e
  // gravar a lista lida no começo a apagaria. Sai só o que foi mesmo processado.
  const refused = new Map(rejected.map((p) => [p.guid, p]));
  const kept = (await store.read()).filter((p) => !done.has(p.guid)).map((p) => refused.get(p.guid) ?? p);
  if (done.size + refused.size > 0) await store.write(kept);
  return { sent, rejected, left: kept.filter((p) => !p.error).length };
}
