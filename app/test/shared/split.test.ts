import { describe, expect, it } from "vitest";
import { computeSplit, validatePaid, type SplitInput } from "../../src/shared/split";

const soma = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
const owed = (cost: number, split: SplitInput) => {
  const r = computeSplit(cost, split);
  if (!r.ok) throw new Error("esperava ok, veio " + r.error);
  return r.owed;
};

describe("divisão igual", () => {
  it("reparte e fecha no total, com a sobra em ordem de id", () => {
    expect(owed(1000, { type: "equal", userIds: ["c", "a", "b"] })).toEqual({ a: 334, b: 333, c: 333 });
    expect(owed(9600, { type: "equal", userIds: ["a", "b", "c", "d"] })).toEqual({ a: 2400, b: 2400, c: 2400, d: 2400 });
  });
  it("uma pessoa só fica com tudo", () => {
    expect(owed(1234, { type: "equal", userIds: ["a"] })).toEqual({ a: 1234 });
  });
  it("ninguém selecionado é erro; repetido conta uma vez", () => {
    expect(computeSplit(1000, { type: "equal", userIds: [] })).toMatchObject({ ok: false, error: "no_people" });
    expect(owed(1000, { type: "equal", userIds: ["a", "a", "b"] })).toEqual({ a: 500, b: 500 });
  });
});

describe("valores exatos", () => {
  it("aceita quando soma o total", () => {
    expect(owed(1000, { type: "exact", amounts: { a: 700, b: 300 } })).toEqual({ a: 700, b: 300 });
  });
  it("diz quanto falta ou sobra", () => {
    expect(computeSplit(1000, { type: "exact", amounts: { a: 700, b: 200 } })).toEqual({
      ok: false,
      error: "sum_mismatch",
      diffMinor: 100,
    });
    expect(computeSplit(1000, { type: "exact", amounts: { a: 700, b: 400 } })).toEqual({
      ok: false,
      error: "sum_mismatch",
      diffMinor: -100,
    });
  });
  it("recusa valor negativo e ignora quem ficou com zero", () => {
    expect(computeSplit(1000, { type: "exact", amounts: { a: 1100, b: -100 } })).toMatchObject({ error: "negative" });
    expect(owed(1000, { type: "exact", amounts: { a: 1000, b: 0 } })).toEqual({ a: 1000 });
  });
});

describe("percentuais (em centésimos de %)", () => {
  it("reparte pelo percentual e fecha no total", () => {
    expect(owed(1000, { type: "percent", percents: { a: 5000, b: 3000, c: 2000 } })).toEqual({ a: 500, b: 300, c: 200 });
    const tercos = owed(1000, { type: "percent", percents: { a: 3333, b: 3333, c: 3334 } });
    expect(soma(tercos)).toBe(1000);
  });
  it("tem de somar 100%", () => {
    expect(computeSplit(1000, { type: "percent", percents: { a: 5000, b: 4000 } })).toEqual({
      ok: false,
      error: "percent_mismatch",
      diffMinor: 1000,
    });
    expect(computeSplit(1000, { type: "percent", percents: { a: 6000, b: 5000 } })).toMatchObject({
      error: "percent_mismatch",
      diffMinor: -1000,
    });
  });
});

describe("cotas (em centésimos de cota)", () => {
  it("reparte na proporção das cotas", () => {
    expect(owed(900, { type: "shares", shares: { a: 200, b: 100 } })).toEqual({ a: 600, b: 300 });
    expect(owed(1000, { type: "shares", shares: { a: 150, b: 100, c: 50 } })).toEqual({ a: 500, b: 333, c: 167 });
  });
  it("sem nenhuma cota é erro; cota zero fica de fora", () => {
    expect(computeSplit(900, { type: "shares", shares: { a: 0, b: 0 } })).toMatchObject({ error: "no_people" });
    expect(owed(900, { type: "shares", shares: { a: 100, b: 0 } })).toEqual({ a: 900 });
  });
});

describe("ajuste", () => {
  it("cada um paga o seu ajuste e o resto é dividido igual", () => {
    // 100,00 com +10,00 para a: resto 90,00 dividido por 3 = 30,00
    expect(owed(10000, { type: "adjustment", adjustments: { a: 1000, b: 0, c: 0 } })).toEqual({
      a: 4000,
      b: 3000,
      c: 3000,
    });
  });
  it("fecha no total mesmo com resto quebrado", () => {
    const r = owed(10000, { type: "adjustment", adjustments: { a: 1, b: 0, c: 0 } });
    expect(soma(r)).toBe(10000);
  });
  it("ajustes acima do total é erro", () => {
    expect(computeSplit(1000, { type: "adjustment", adjustments: { a: 800, b: 300 } })).toMatchObject({
      error: "adjustment_exceeds",
    });
  });
});

describe("quem pagou", () => {
  it("aceita um ou vários pagadores que somem o total", () => {
    expect(validatePaid(1000, { a: 1000 })).toEqual({ ok: true, paid: { a: 1000 } });
    expect(validatePaid(1000, { a: 600, b: 400, c: 0 })).toEqual({ ok: true, paid: { a: 600, b: 400 } });
  });
  it("recusa quando não fecha, e diz a diferença", () => {
    expect(validatePaid(1000, { a: 600, b: 300 })).toEqual({ ok: false, error: "sum_mismatch", diffMinor: 100 });
    expect(validatePaid(1000, {})).toMatchObject({ ok: false, error: "no_people" });
    expect(validatePaid(1000, { a: 1200, b: -200 })).toMatchObject({ error: "negative" });
  });
});

describe("entradas estranhas", () => {
  it("custo zero ou negativo é recusado", () => {
    expect(computeSplit(0, { type: "equal", userIds: ["a"] })).toMatchObject({ ok: false, error: "invalid_cost" });
    expect(computeSplit(-5, { type: "equal", userIds: ["a"] })).toMatchObject({ ok: false, error: "invalid_cost" });
  });
  it("valor quebrado (não inteiro) é recusado", () => {
    expect(computeSplit(1000, { type: "exact", amounts: { a: 999.5, b: 0.5 } })).toMatchObject({ ok: false, error: "negative" });
  });
});
