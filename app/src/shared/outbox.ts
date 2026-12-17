import type { ExpenseInput } from "./schemas";

/**
 * Fila de despesas lançadas sem conexão. Cada despesa já leva o `guid` criado no
 * formulário, então reenviar é seguro: a API reconhece e não duplica.
 * O armazenamento e o envio são injetados, para a regra poder ser testada sem navegador.
 */

export type Pending = { guid: string; body: ExpenseInput; queuedAt: number };

export type OutboxStore = {
  read(): Promise<Pending[]>;
  write(items: Pending[]): Promise<void>;
};

/** O que o envio pode responder: foi, sem rede (tenta depois) ou recusado (não adianta repetir). */
export type SendResult = "sent" | "offline" | "rejected";

export async function enqueue(store: OutboxStore, body: ExpenseInput, now = Date.now()): Promise<number> {
  const items = await store.read();
  if (!items.some((p) => p.guid === body.guid)) items.push({ guid: body.guid, body, queuedAt: now });
  await store.write(items);
  return items.length;
}

/**
 * Tenta enviar tudo, na ordem em que foi lançado. Para na primeira falha de rede,
 * mantendo o resto na fila; o que a API recusou sai da fila e é devolvido para avisar a pessoa.
 */
export async function flush(
  store: OutboxStore,
  send: (body: ExpenseInput) => Promise<SendResult>,
): Promise<{ sent: number; rejected: Pending[]; left: number }> {
  const items = await store.read();
  const rejected: Pending[] = [];
  const done = new Set<string>();
  let sent = 0;
  for (const item of items) {
    const result = await send(item.body);
    if (result === "offline") break;
    done.add(item.guid);
    if (result === "sent") sent++;
    else rejected.push(item);
  }
  // Relê antes de gravar: uma despesa pode ter entrado na fila durante o envio, e
  // gravar a lista lida no começo a apagaria. Sai só o que foi mesmo processado.
  const left = (await store.read()).filter((p) => !done.has(p.guid));
  if (done.size > 0) await store.write(left);
  return { sent, rejected, left: left.length };
}
