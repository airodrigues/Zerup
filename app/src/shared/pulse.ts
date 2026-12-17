import type { ExpenseDto } from "./schemas";

type Entry = Pick<ExpenseDto, "date" | "currencyCode" | "costMinor" | "isPayment" | "deletedAt">;

/** O intervalo é o da viagem, mesmo quando ela já terminou. */
export function pulse(entries: Entry[], currency: string, fallback: string) {
  const amounts = new Map<string, number>();
  for (const e of entries) {
    if (e.isPayment || e.deletedAt != null || e.currencyCode !== currency) continue;
    amounts.set(e.date, (amounts.get(e.date) ?? 0) + e.costMinor);
  }
  return dailyPulse(amounts, fallback);
}

export function dailyPulse(amounts: Map<string, number>, fallback: string) {
  const dates = [...amounts.keys()].sort();
  const total = [...amounts.values()].reduce((sum, amount) => sum + amount, 0);
  const end = Date.parse(dates.at(-1) ?? fallback);
  const start = Date.parse(dates[0] ?? fallback);
  const length = Math.max(5, 1 + (end - start) / 86400000);
  const days = Array.from({ length }, (_, i) => {
    const date = new Date(end - (length - 1 - i) * 86400000).toISOString().slice(0, 10);
    return { date, amount: amounts.get(date) ?? 0 };
  });
  return { total, days };
}
