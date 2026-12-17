import { describe, expect, it } from "vitest";
import { allocate, currencyOf, formatMoney, parseMoney } from "../../src/shared/money";

describe("allocate", () => {
  it("divide igual e dá a sobra a quem vem primeiro", () => {
    expect(allocate(1000, [1, 1, 1])).toEqual([334, 333, 333]);
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(1, [1, 1])).toEqual([1, 0]);
    expect(allocate(2, [1, 1, 1])).toEqual([1, 1, 0]);
  });

  it("respeita os pesos", () => {
    expect(allocate(100, [50, 30, 20])).toEqual([50, 30, 20]);
    expect(allocate(1000, [2, 1])).toEqual([667, 333]);
  });

  it("a sobra vai para o maior resto, não para o primeiro", () => {
    // 100 em pesos 1:2 → 33,33 e 66,67: o centavo que sobra é do segundo
    expect(allocate(100, [1, 2])).toEqual([33, 67]);
  });

  it("sempre soma exatamente o total", () => {
    for (const total of [0, 1, 7, 99, 100, 101, 12345, 999999]) {
      for (const weights of [[1], [1, 1], [1, 1, 1], [3, 7, 11, 13], [1, 0, 2], [10000, 1]]) {
        const parts = allocate(total, weights);
        expect(parts.reduce((a, b) => a + b, 0), `${total} ${weights}`).toBe(total);
        expect(parts.every((p) => Number.isInteger(p) && p >= 0)).toBe(true);
      }
    }
  });

  it("peso zero recebe zero; sem peso algum, tudo zero", () => {
    expect(allocate(100, [1, 0, 1])).toEqual([50, 0, 50]);
    expect(allocate(100, [0, 0])).toEqual([0, 0]);
    expect(allocate(100, [])).toEqual([]);
  });

  it("total negativo (estorno) também fecha", () => {
    const parts = allocate(-100, [1, 1, 1]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(-100);
  });
});

describe("parseMoney", () => {
  it.each([
    ["12,50", 1250],
    ["12.50", 1250],
    ["12", 1200],
    ["12,5", 1250],
    ["0,05", 5],
    ["1.234,56", 123456],
    ["1,234.56", 123456],
    ["1234,56", 123456],
    ["R$ 12,50", 1250],
    [" 7 ", 700],
    ["1.000", 100000],
    ["1.000.000,00", 100000000],
    ["0", 0],
  ])("%j em BRL vira %i", (input, expected) => {
    expect(parseMoney(input, "BRL")).toBe(expected);
  });

  it("moeda sem centavos", () => {
    expect(parseMoney("1200", "JPY")).toBe(1200);
    expect(parseMoney("1.200", "CLP")).toBe(1200);
    expect(parseMoney("12,5", "JPY")).toBeNull();
  });

  it.each(["", "abc", "12,345", "1,2,3", "-5", "12,", ",5", "1e3", "99999999999999"])("%j é inválido", (input) => {
    expect(parseMoney(input, "BRL")).toBeNull();
  });
});

describe("formatMoney", () => {
  const limpa = (s: string) => s.replace(/\s/g, " ");
  it("formata no padrão brasileiro", () => {
    expect(limpa(formatMoney(1250, "BRL"))).toBe("R$ 12,50");
    expect(limpa(formatMoney(123456, "BRL"))).toBe("R$ 1.234,56");
    expect(limpa(formatMoney(0, "BRL"))).toBe("R$ 0,00");
    expect(limpa(formatMoney(-500, "BRL"))).toBe("-R$ 5,00");
  });
  it("usa as casas da moeda", () => {
    expect(limpa(formatMoney(1200, "JPY"))).toMatch(/1\.200$/);
    expect(limpa(formatMoney(1250, "USD"))).toBe("US$ 12,50");
  });
  it("conhece a moeda padrão e recusa código desconhecido", () => {
    expect(currencyOf("BRL")?.decimals).toBe(2);
    expect(currencyOf("XXX")).toBeUndefined();
  });
});
