import { describe, expect, it } from "vitest";
import { extractJson, normalizeReceipt } from "../../src/shared/receipt";

describe("extractJson", () => {
  it("acha o objeto mesmo embrulhado em texto ou bloco de código", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('Aqui está:\n```json\n{"a":{"b":"}"},"c":[1,2]}\n```\nPronto.')).toEqual({ a: { b: "}" }, c: [1, 2] });
  });
  it("devolve null quando não há JSON válido", () => {
    expect(extractJson("não consegui ler")).toBeNull();
    expect(extractJson('{"a": ')).toBeNull();
    expect(extractJson("")).toBeNull();
  });
});

describe("normalizeReceipt", () => {
  const bom = {
    merchant: "  Pizzaria   do Zé ",
    date: "2026-11-28",
    total: 138.6,
    items: [
      { name: "Pizza grande calabresa", amount: 72 },
      { name: "Refrigerante 2L", amount: 14 },
      { name: "Chope", amount: 18 },
      { name: "Petit gateau", amount: 22 },
    ],
    adjustments: [{ name: "Taxa de serviço", amount: 12.6 }],
  };

  it("converte para centavos e não avisa nada quando a conta fecha", () => {
    const r = normalizeReceipt(bom, "BRL");
    expect(r).toMatchObject({ merchant: "Pizzaria do Zé", date: "2026-11-28", totalMinor: 13860, warnings: [] });
    expect(r.items.map((i) => i.amountMinor)).toEqual([7200, 1400, 1800, 2200]);
    expect(r.adjustments).toEqual([{ name: "Taxa de serviço", amountMinor: 1260 }]);
  });

  it("valor com ruído de ponto flutuante vira o centavo certo", () => {
    const r = normalizeReceipt({ ...bom, total: 0.1 + 0.2, items: [{ name: "x", amount: 0.30000000000000004 }], adjustments: [] }, "BRL");
    expect(r.totalMinor).toBe(30);
    expect(r.items[0]!.amountMinor).toBe(30);
    expect(r.warnings).toEqual([]);
  });

  it("aceita valores e datas em texto, no formato brasileiro", () => {
    const r = normalizeReceipt({ merchant: null, date: "28/11/26", total: "R$ 1.234,56", items: [{ name: "Compra", amount: "1.234,56" }], adjustments: [] }, "BRL");
    expect(r).toMatchObject({ date: "2026-11-28", totalMinor: 123456, warnings: [] });
    // ano com quatro dígitos não pode ser lido como dois
    expect(normalizeReceipt({ date: "28/11/2026" }, "BRL").date).toBe("2026-11-28");
    expect(normalizeReceipt({ date: "05.03.2025" }, "BRL").date).toBe("2025-03-05");
  });

  it("desconto fica negativo nos ajustes e nunca entra como item", () => {
    const r = normalizeReceipt({ ...bom, total: 128.6, adjustments: [{ name: "Taxa", amount: 12.6 }, { name: "Cupom", amount: -10 }], items: [...bom.items, { name: "Estorno", amount: -5 }] }, "BRL");
    expect(r.adjustments).toEqual([{ name: "Taxa", amountMinor: 1260 }, { name: "Cupom", amountMinor: -1000 }]);
    expect(r.items).toHaveLength(4);
    expect(r.warnings).toEqual([]);
  });

  it("avisa quando os itens não somam o total", () => {
    const r = normalizeReceipt({ ...bom, total: 150 }, "BRL");
    expect(r.warnings).toEqual(["sum_mismatch"]);
  });

  it("avisa quando faltam itens ou total", () => {
    expect(normalizeReceipt({ merchant: "Loja", date: null, total: 50, items: [], adjustments: [] }, "BRL").warnings).toEqual(["no_items"]);
    expect(normalizeReceipt({ merchant: "Loja", date: null, total: null, items: [{ name: "a", amount: 5 }], adjustments: [] }, "BRL").warnings).toEqual(["no_total"]);
  });

  it("resposta malformada vira sugestão vazia, sem lançar", () => {
    for (const lixo of [null, undefined, "texto", 42, [], { items: "não é lista", total: "abc", date: 20261128, merchant: 5 }]) {
      const r = normalizeReceipt(lixo, "BRL");
      expect(r).toEqual({ merchant: null, date: null, totalMinor: null, items: [], adjustments: [], warnings: ["no_items", "no_total"] });
    }
  });

  it("descarta linhas inválidas, datas impossíveis e valores absurdos", () => {
    const r = normalizeReceipt(
      {
        merchant: "x".repeat(300),
        date: "31/02/2026",
        total: 1e15,
        items: [{ name: "", amount: 5 }, { name: "ok", amount: 5 }, { name: "zero", amount: 0 }, { name: "nan", amount: NaN }, { amount: 3 }, "texto", null],
        adjustments: [],
      },
      "BRL",
    );
    expect(r.merchant).toHaveLength(120);
    expect(r.date).toBeNull();
    expect(r.totalMinor).toBeNull();
    expect(r.items).toEqual([{ name: "ok", amountMinor: 500 }]);
  });

  it("corta em 100 itens", () => {
    const items = Array.from({ length: 250 }, (_, i) => ({ name: `item ${i}`, amount: 1 }));
    expect(normalizeReceipt({ merchant: null, date: null, total: 250, items, adjustments: [] }, "BRL").items).toHaveLength(100);
  });

  it("moeda sem centavos", () => {
    const r = normalizeReceipt({ merchant: null, date: null, total: 1200, items: [{ name: "a", amount: 1200 }], adjustments: [] }, "JPY");
    expect(r.totalMinor).toBe(1200);
    expect(r.warnings).toEqual([]);
  });
});
