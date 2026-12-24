import { describe, expect, it } from "vitest";
import { discard, enqueue, flush, retry, type OutboxStore, type Pending, type SendResult } from "../../src/shared/outbox";
import type { ExpenseInput } from "../../src/shared/schemas";

function memoria(): OutboxStore & { items: Pending[] } {
  const s = {
    items: [] as Pending[],
    async read() {
      return [...s.items];
    },
    async write(items: Pending[]) {
      s.items = [...items];
    },
  };
  return s;
}

const despesa = (guid: string): ExpenseInput => ({
  guid,
  description: guid,
  costMinor: 1000,
  currencyCode: "BRL",
  date: "2026-11-30",
  paid: { a: 1000 },
  split: { type: "equal", userIds: ["a", "b"] },
});

describe("fila de despesas sem conexão", () => {
  it("guarda na ordem e não repete o mesmo guid", async () => {
    const store = memoria();
    expect(await enqueue(store, despesa("guid-0001"), 1)).toBe(1);
    expect(await enqueue(store, despesa("guid-0002"), 2)).toBe(2);
    expect(await enqueue(store, despesa("guid-0001"), 3)).toBe(2);
    expect(store.items.map((p) => p.guid)).toEqual(["guid-0001", "guid-0002"]);
  });

  it("envia tudo quando há rede e esvazia a fila", async () => {
    const store = memoria();
    await enqueue(store, despesa("guid-0001"));
    await enqueue(store, despesa("guid-0002"));
    const enviados: string[] = [];
    const r = await flush(store, async (b) => {
      enviados.push(b.guid);
      return "sent";
    });
    expect(r).toEqual({ sent: 2, rejected: [], left: 0 });
    expect(enviados).toEqual(["guid-0001", "guid-0002"]);
    expect(store.items).toEqual([]);
  });

  it("sem rede no meio, para ali e mantém o resto na ordem", async () => {
    const store = memoria();
    for (const g of ["guid-0001", "guid-0002", "guid-0003"]) await enqueue(store, despesa(g));
    const respostas: SendResult[] = ["sent", "offline", "sent"];
    const r = await flush(store, async () => respostas.shift()!);
    expect(r).toMatchObject({ sent: 1, left: 2 });
    expect(store.items.map((p) => p.guid)).toEqual(["guid-0002", "guid-0003"]);
  });

  const recusaSegunda = async (b: ExpenseInput): Promise<SendResult> =>
    b.guid === "guid-0002" ? { rejected: "O grupo foi encerrado." } : "sent";

  it("o que a API recusa fica guardado com o motivo; o resto segue", async () => {
    const store = memoria();
    for (const g of ["guid-0001", "guid-0002", "guid-0003"]) await enqueue(store, despesa(g));
    const r = await flush(store, recusaSegunda);
    expect(r).toMatchObject({ sent: 2, left: 0 });
    expect(r.rejected.map((p) => p.guid)).toEqual(["guid-0002"]);
    expect(store.items).toMatchObject([{ guid: "guid-0002", error: "O grupo foi encerrado." }]);
  });

  it("despesa recusada não é reenviada sozinha nem avisada de novo", async () => {
    const store = memoria();
    await enqueue(store, despesa("guid-0002"));
    await flush(store, recusaSegunda);
    let chamadas = 0;
    const r = await flush(store, async () => {
      chamadas++;
      return "sent";
    });
    expect(chamadas).toBe(0);
    expect(r.rejected).toEqual([]);
    expect(store.items).toHaveLength(1);
  });

  it("tentar de novo devolve a despesa à fila de envio", async () => {
    const store = memoria();
    await enqueue(store, despesa("guid-0002"));
    await flush(store, recusaSegunda);
    await retry(store, "guid-0002");
    expect(await flush(store, async () => "sent")).toMatchObject({ sent: 1, left: 0 });
    expect(store.items).toEqual([]);
  });

  it("só sai sem envio quando a pessoa descarta", async () => {
    const store = memoria();
    for (const g of ["guid-0001", "guid-0002"]) await enqueue(store, despesa(g));
    await discard(store, "guid-0002");
    expect(store.items.map((p) => p.guid)).toEqual(["guid-0001"]);
  });

  it("fila vazia não faz nada", async () => {
    const store = memoria();
    let chamadas = 0;
    const r = await flush(store, async () => {
      chamadas++;
      return "sent";
    });
    expect(r).toEqual({ sent: 0, rejected: [], left: 0 });
    expect(chamadas).toBe(0);
  });
});

describe("fila offline durante um envio", () => {
  it("despesa enfileirada enquanto outra é enviada continua na fila", async () => {
    const store = memoria();
    await enqueue(store, despesa("guid-0001"));
    const r = await flush(store, async () => {
      await enqueue(store, despesa("guid-0002"));
      return "sent";
    });
    expect(r.sent).toBe(1);
    expect(r.left).toBe(1);
    expect(store.items.map((p) => p.guid)).toEqual(["guid-0002"]);
  });
});
