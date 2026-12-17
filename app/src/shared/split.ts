import { allocate } from "./money";

/**
 * Como uma despesa é repartida. Os números são sempre inteiros:
 * valores em unidades mínimas, percentuais e cotas em centésimos.
 */
export type SplitInput =
  | { type: "equal"; userIds: string[] }
  | { type: "exact"; amounts: Record<string, number> }
  | { type: "percent"; percents: Record<string, number> }
  | { type: "shares"; shares: Record<string, number> }
  | { type: "adjustment"; adjustments: Record<string, number> };

export type SplitType = SplitInput["type"];
export const SPLIT_TYPES: SplitType[] = ["equal", "exact", "percent", "shares", "adjustment"];

export type SplitError =
  | "invalid_cost"
  | "no_people"
  | "sum_mismatch"
  | "percent_mismatch"
  | "negative"
  | "adjustment_exceeds";

export type SplitResult =
  | { ok: true; owed: Record<string, number> }
  | { ok: false; error: SplitError; diffMinor?: number };

export const FULL_PERCENT = 10_000;

const isWhole = (n: number) => Number.isSafeInteger(n) && n >= 0;

/** Ordem estável das pessoas: é ela que decide quem fica com o centavo que sobra. */
const sorted = (ids: Iterable<string>) => [...new Set(ids)].sort();

function build(ids: string[], values: number[]): Record<string, number> {
  const out: Record<string, number> = {};
  ids.forEach((id, i) => {
    if (values[i]! !== 0) out[id] = values[i]!;
  });
  return out;
}

/** Calcula quanto cada pessoa deve. A soma do resultado é sempre igual ao custo. */
export function computeSplit(costMinor: number, split: SplitInput): SplitResult {
  if (!Number.isSafeInteger(costMinor) || costMinor <= 0) return { ok: false, error: "invalid_cost" };

  switch (split.type) {
    case "equal": {
      const ids = sorted(split.userIds);
      if (ids.length === 0) return { ok: false, error: "no_people" };
      return { ok: true, owed: build(ids, allocate(costMinor, ids.map(() => 1))) };
    }

    case "exact": {
      const ids = sorted(Object.keys(split.amounts));
      const values = ids.map((id) => split.amounts[id]!);
      if (!values.every(isWhole)) return { ok: false, error: "negative" };
      const total = values.reduce((a, b) => a + b, 0);
      if (total === 0) return { ok: false, error: "no_people" };
      if (total !== costMinor) return { ok: false, error: "sum_mismatch", diffMinor: costMinor - total };
      return { ok: true, owed: build(ids, values) };
    }

    case "percent": {
      const ids = sorted(Object.keys(split.percents));
      const values = ids.map((id) => split.percents[id]!);
      if (!values.every(isWhole)) return { ok: false, error: "negative" };
      const total = values.reduce((a, b) => a + b, 0);
      if (total === 0) return { ok: false, error: "no_people" };
      if (total !== FULL_PERCENT) return { ok: false, error: "percent_mismatch", diffMinor: FULL_PERCENT - total };
      return { ok: true, owed: build(ids, allocate(costMinor, values)) };
    }

    case "shares": {
      const ids = sorted(Object.keys(split.shares));
      const values = ids.map((id) => split.shares[id]!);
      if (!values.every(isWhole)) return { ok: false, error: "negative" };
      if (values.reduce((a, b) => a + b, 0) === 0) return { ok: false, error: "no_people" };
      return { ok: true, owed: build(ids, allocate(costMinor, values)) };
    }

    case "adjustment": {
      const ids = sorted(Object.keys(split.adjustments));
      if (ids.length === 0) return { ok: false, error: "no_people" };
      const adj = ids.map((id) => split.adjustments[id]!);
      if (!adj.every(isWhole)) return { ok: false, error: "negative" };
      const extra = adj.reduce((a, b) => a + b, 0);
      if (extra > costMinor) return { ok: false, error: "adjustment_exceeds", diffMinor: costMinor - extra };
      const base = allocate(costMinor - extra, ids.map(() => 1));
      return { ok: true, owed: build(ids, base.map((b, i) => b + adj[i]!)) };
    }
  }
}

export type PaidResult =
  | { ok: true; paid: Record<string, number> }
  | { ok: false; error: SplitError; diffMinor?: number };

/** Confere quem pagou: valores inteiros, não negativos, somando o custo. */
export function validatePaid(costMinor: number, paid: Record<string, number>): PaidResult {
  if (!Number.isSafeInteger(costMinor) || costMinor <= 0) return { ok: false, error: "invalid_cost" };
  const ids = sorted(Object.keys(paid));
  const values = ids.map((id) => paid[id]!);
  if (!values.every(isWhole)) return { ok: false, error: "negative" };
  const total = values.reduce((a, b) => a + b, 0);
  if (total === 0) return { ok: false, error: "no_people" };
  if (total !== costMinor) return { ok: false, error: "sum_mismatch", diffMinor: costMinor - total };
  return { ok: true, paid: build(ids, values) };
}

/** Todo mundo que aparece numa divisão, tenha ficado com valor ou não. */
export function splitUserIds(split: SplitInput): string[] {
  switch (split.type) {
    case "equal":
      return sorted(split.userIds);
    case "exact":
      return sorted(Object.keys(split.amounts));
    case "percent":
      return sorted(Object.keys(split.percents));
    case "shares":
      return sorted(Object.keys(split.shares));
    case "adjustment":
      return sorted(Object.keys(split.adjustments));
  }
}
