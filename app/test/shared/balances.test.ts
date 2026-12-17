import { describe, expect, it } from "vitest";
import { expenseDebts, netByUser, simplifyDebts, sumDebts, type ShareRow } from "../../src/shared/balances";

const row = (expenseId: string, userId: string, paid: number, owed: number): ShareRow => ({ expenseId, userId, paid, owed });

describe("netByUser", () => {
  it("é pago menos devido, somado por pessoa", () => {
    const shares = [row("e1", "a", 900, 300), row("e1", "b", 0, 300), row("e1", "c", 0, 300), row("e2", "b", 200, 100), row("e2", "a", 0, 100)];
    expect(netByUser(shares)).toEqual({ a: 500, b: -200, c: -300 });
  });
});

describe("expenseDebts", () => {
  it("um pagador, três pessoas: os outros dois devem a quem pagou", () => {
    const debts = expenseDebts([row("e", "a", 900, 300), row("e", "b", 0, 300), row("e", "c", 0, 300)]);
    expect(debts).toEqual([
      { from: "b", to: "a", amount: 300 },
      { from: "c", to: "a", amount: 300 },
    ]);
  });

  it("dois pagadores: devedores são casados com credores em ordem de id", () => {
    // a pagou 600, b pagou 400; quatro pessoas devem 250 cada
    const debts = expenseDebts([
      row("e", "a", 600, 250),
      row("e", "b", 400, 250),
      row("e", "c", 0, 250),
      row("e", "d", 0, 250),
    ]);
    // líquidos: a +350, b +150, c -250, d -250
    expect(debts).toEqual([
      { from: "c", to: "a", amount: 250 },
      { from: "d", to: "a", amount: 100 },
      { from: "d", to: "b", amount: 150 },
    ]);
    const total = debts.reduce((s, d) => s + d.amount, 0);
    expect(total).toBe(500);
  });

  it("quem pagou a própria parte não deve nem recebe", () => {
    expect(expenseDebts([row("e", "a", 500, 500), row("e", "b", 500, 500)])).toEqual([]);
  });

  it("acerto: quem paga zera o que devia", () => {
    expect(expenseDebts([row("p", "b", 300, 0), row("p", "a", 0, 300)])).toEqual([{ from: "a", to: "b", amount: 300 }]);
  });
});

describe("sumDebts", () => {
  it("soma por par e compensa os dois sentidos", () => {
    const out = sumDebts([
      { from: "b", to: "a", amount: 300 },
      { from: "b", to: "a", amount: 200 },
      { from: "a", to: "b", amount: 100 },
      { from: "c", to: "a", amount: 50 },
    ]);
    expect(out).toEqual([
      { from: "b", to: "a", amount: 400 },
      { from: "c", to: "a", amount: 50 },
    ]);
  });
  it("par zerado some", () => {
    expect(sumDebts([{ from: "b", to: "a", amount: 300 }, { from: "a", to: "b", amount: 300 }])).toEqual([]);
  });
});

describe("simplifyDebts", () => {
  const liquido = (debts: { from: string; to: string; amount: number }[]) => {
    const net: Record<string, number> = {};
    for (const d of debts) {
      net[d.from] = (net[d.from] ?? 0) - d.amount;
      net[d.to] = (net[d.to] ?? 0) + d.amount;
    }
    return net;
  };

  it("a deve a b que deve a c vira a deve a c", () => {
    // a -100, b 0, c +100
    expect(simplifyDebts({ a: -100, b: 0, c: 100 })).toEqual([{ from: "a", to: "c", amount: 100 }]);
  });

  it("preserva o líquido de cada pessoa e usa no máximo n-1 pagamentos", () => {
    const casos: Record<string, number>[] = [
      { a: 500, b: -200, c: -300 },
      { a: 700, b: 300, c: -400, d: -600 },
      { a: 1, b: 1, c: 1, d: -3 },
      { a: 250, b: -250 },
      { a: 0, b: 0 },
      { a: 1234, b: -34, c: -1000, d: -200, e: 0 },
    ];
    for (const net of casos) {
      const debts = simplifyDebts(net);
      const pessoas = Object.keys(net).filter((k) => net[k] !== 0).length;
      expect(debts.length).toBeLessThanOrEqual(Math.max(0, pessoas - 1));
      const depois = liquido(debts);
      for (const id of Object.keys(net)) expect(depois[id] ?? 0, id).toBe(net[id]);
      expect(debts.every((d) => d.amount > 0 && d.from !== d.to)).toBe(true);
    }
  });

  it("é determinístico: mesma entrada em outra ordem dá a mesma saída", () => {
    const a = simplifyDebts({ a: 300, b: -100, c: -200 });
    const b = simplifyDebts({ c: -200, b: -100, a: 300 });
    expect(a).toEqual(b);
  });
});
