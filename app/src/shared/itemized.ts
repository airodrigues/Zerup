import { allocate } from "./money";

/** Divisão por itens: a conta do restaurante, com cada pessoa marcando o que consumiu. */

export type BillItem = { id: string; name: string; amountMinor: number; claimedBy: string[] };
/** Taxa de serviço, couvert, gorjeta (positivo) ou desconto (negativo), rateado pelo consumo. */
export type BillAdjustment = { id: string; name: string; amountMinor: number };

export type ItemizedResult =
  | { ok: true; owed: Record<string, number>; total: number }
  | { ok: false; error: "empty" | "unclaimed" | "negative_total"; itemIds?: string[] };

export function billTotal(items: BillItem[], adjustments: BillAdjustment[]): number {
  return items.reduce((s, i) => s + i.amountMinor, 0) + adjustments.reduce((s, a) => s + a.amountMinor, 0);
}

/** Quanto cada pessoa consumiu em itens, sem os ajustes. Itens sem dono ficam de fora. */
export function subtotals(items: BillItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) {
    const who = [...new Set(item.claimedBy)].sort();
    if (who.length === 0) continue;
    const parts = allocate(item.amountMinor, who.map(() => 1));
    who.forEach((u, i) => {
      out[u] = (out[u] ?? 0) + parts[i]!;
    });
  }
  return out;
}

/**
 * Fecha a conta: cada item é dividido igual entre quem o marcou, e a soma dos
 * ajustes é rateada na proporção do consumo. O resultado soma exatamente o total.
 */
export function computeItemized(items: BillItem[], adjustments: BillAdjustment[]): ItemizedResult {
  if (items.length === 0) return { ok: false, error: "empty" };
  const unclaimed = items.filter((i) => i.claimedBy.length === 0).map((i) => i.id);
  if (unclaimed.length > 0) return { ok: false, error: "unclaimed", itemIds: unclaimed };

  const total = billTotal(items, adjustments);
  if (total <= 0) return { ok: false, error: "negative_total" };

  const base = subtotals(items);
  const ids = Object.keys(base).sort();
  const extra = adjustments.reduce((s, a) => s + a.amountMinor, 0);
  const share = allocate(
    extra,
    ids.map((u) => base[u]!),
  );
  const owed: Record<string, number> = {};
  ids.forEach((u, i) => {
    owed[u] = base[u]! + share[i]!;
  });
  if (Object.values(owed).some((v) => v < 0)) return { ok: false, error: "negative_total" };
  for (const u of ids) if (owed[u] === 0) delete owed[u];
  return { ok: true, owed, total };
}
