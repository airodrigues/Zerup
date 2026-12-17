import { describe, expect, it } from "vitest";
import { billTotal, computeItemized, type BillAdjustment, type BillItem } from "../../src/shared/itemized";

const item = (id: string, amountMinor: number, claimedBy: string[]): BillItem => ({ id, name: id, amountMinor, claimedBy });
const adj = (id: string, amountMinor: number): BillAdjustment => ({ id, name: id, amountMinor });
const soma = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

describe("computeItemized", () => {
  it("cada um paga o que marcou; item compartilhado é dividido igual", () => {
    const r = computeItemized([item("pizza", 6000, ["a", "b"]), item("suco", 900, ["a"]), item("cerveja", 1500, ["b"])], []);
    expect(r).toEqual({ ok: true, total: 8400, owed: { a: 3900, b: 4500 } });
  });

  it("item que não divide redondo fecha no valor do item", () => {
    const r = computeItemized([item("porcao", 1000, ["a", "b", "c"])], []);
    expect(r.ok && r.owed).toEqual({ a: 334, b: 333, c: 333 });
  });

  it("taxa de serviço é rateada na proporção do consumo", () => {
    // a consumiu 60,00 e b 40,00; 10% = 10,00 → 6,00 e 4,00
    const r = computeItemized([item("x", 6000, ["a"]), item("y", 4000, ["b"])], [adj("servico", 1000)]);
    expect(r).toEqual({ ok: true, total: 11000, owed: { a: 6600, b: 4400 } });
  });

  it("desconto reduz na mesma proporção", () => {
    const r = computeItemized([item("x", 6000, ["a"]), item("y", 4000, ["b"])], [adj("cupom", -1000)]);
    expect(r).toEqual({ ok: true, total: 9000, owed: { a: 5400, b: 3600 } });
  });

  it("a soma das partes é sempre o total, com ajustes quebrados", () => {
    const itens = [item("i1", 3333, ["a", "b", "c"]), item("i2", 1999, ["a", "c"]), item("i3", 701, ["b"])];
    const ajustes = [adj("servico", 603), adj("couvert", 1000), adj("desconto", -77)];
    const r = computeItemized(itens, ajustes);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.total).toBe(billTotal(itens, ajustes));
      expect(soma(r.owed)).toBe(r.total);
      expect(Object.values(r.owed).every((v) => Number.isInteger(v) && v >= 0)).toBe(true);
    }
  });

  it("item sem dono impede, e diz quais", () => {
    const r = computeItemized([item("a1", 1000, ["a"]), item("solto", 500, []), item("outro", 700, [])], []);
    expect(r).toEqual({ ok: false, error: "unclaimed", itemIds: ["solto", "outro"] });
  });

  it("sem itens, ou com desconto maior que a conta, é recusado", () => {
    expect(computeItemized([], [adj("servico", 100)])).toMatchObject({ ok: false, error: "empty" });
    expect(computeItemized([item("x", 1000, ["a"])], [adj("cupom", -1500)])).toMatchObject({ ok: false, error: "negative_total" });
    expect(computeItemized([item("x", 1000, ["a"])], [adj("cupom", -1000)])).toMatchObject({ ok: false, error: "negative_total" });
  });

  it("marcação repetida da mesma pessoa conta uma vez", () => {
    const r = computeItemized([item("x", 1000, ["a", "a", "b"])], []);
    expect(r.ok && r.owed).toEqual({ a: 500, b: 500 });
  });
});
