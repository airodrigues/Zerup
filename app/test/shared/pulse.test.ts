import { expect, it } from "vitest";
import { pulse } from "../../src/shared/pulse";

const item = { date: "2026-01-02", currencyCode: "BRL", costMinor: 325, isPayment: false, deletedAt: null };

it("soma a viagem inteira, separa moedas e ignora acertos e exclusões", () => {
  const result = pulse([
    item, item, { ...item, date: "2025-12-01" }, { ...item, currencyCode: "EUR" },
    { ...item, date: "2026-01-10", isPayment: true }, { ...item, deletedAt: 10 },
  ], "BRL", "2026-02-01");
  expect(result.total).toBe(975);
  expect(result.days[0]).toEqual({ date: "2025-12-01", amount: 325 });
  expect(result.days).toHaveLength(33);
  expect(result.days.slice(-5).map((d) => d.amount)).toEqual([0, 0, 0, 0, 650]);
});

it("mantém dias vazios e inclui 29 de fevereiro sem deslocar o fuso", () => {
  const result = pulse([], "BRL", "2024-03-01");
  expect(result.total).toBe(0);
  expect(result.days[3]).toEqual({ date: "2024-02-29", amount: 0 });
});

it.each([1, 5, 6, 7, 21])("inclui todas as despesas de %i dias em ordem cronológica", (count) => {
  const entries = Array.from({ length: count }, (_, i) => ({
    ...item, date: new Date(Date.UTC(2026, 0, 30 + i)).toISOString().slice(0, 10),
  }));
  const { days, total } = pulse([...entries].reverse(), "BRL", "2026-11-10");
  expect(days).toHaveLength(Math.max(5, count));
  expect(days.slice(-count).map(d => d.date)).toEqual(entries.map(e => e.date));
  expect(days.reduce((sum, d) => sum + d.amount, 0)).toBe(total);
});
