import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { expenseDebts, netByUser, simplifyDebts, sumDebts, type Debt, type ShareRow } from "../../shared/balances";
import type { DebtDto, ExpenseDto, Money, Person } from "../../shared/schemas";
import type { Db } from "../db/client";
import { expenses, departures, groupMembers, groups, shares, users, type ExpenseRow } from "../db/schema";
import { toPerson } from "./people";

/**
 * Livro-razão: lê as partes das despesas e tira os saldos. Nada aqui é gravado;
 * despesa excluída e despesa de grupo excluído ficam de fora de toda conta.
 */

export type LedgerRow = ShareRow & { settlementId?: string; groupId: string | null; currency: string };

/** Despesa viva: não excluída e, se for de grupo, com o grupo também vivo. */
const alive = and(isNull(expenses.deletedAt), or(isNull(expenses.groupId), isNull(groups.deletedAt)));

const rowSelect = {
  expenseId: shares.expenseId,
  userId: shares.userId,
  paid: shares.paidMinor,
  owed: shares.owedMinor,
  groupId: expenses.groupId,
  currency: expenses.currencyCode,
};

/** Todas as partes das despesas vivas em que a pessoa aparece. */
export async function rowsInvolving(db: Db, userId: string): Promise<LedgerRow[]> {
  const mine = db.select({ id: shares.expenseId }).from(shares).where(eq(shares.userId, userId));
  return db
    .select(rowSelect)
    .from(shares)
    .innerJoin(expenses, eq(expenses.id, shares.expenseId))
    .leftJoin(groups, eq(groups.id, expenses.groupId))
    .where(and(alive, inArray(shares.expenseId, mine)));
}

// Pagamentos posteriores ao fechamento abatem só o par escolhido. Não redistribuir
// o saldo dos outros amigos depois que eles já receberam os dados do Pix.
const settlementId = sql<string>`case when ${expenses.isPayment} = 1 and ${expenses.createdAt} > ${groups.closedAt}
  then ${expenses.id} else '' end`;

/** Todas as partes das despesas vivas de um grupo. */
export async function rowsOfGroup(db: Db, groupId: string): Promise<LedgerRow[]> {
  return db
    .select({ ...rowSelect, settlementId })
    .from(shares)
    .innerJoin(expenses, eq(expenses.id, shares.expenseId))
    .innerJoin(groups, eq(groups.id, expenses.groupId))
    .where(and(eq(expenses.groupId, groupId), isNull(expenses.deletedAt)));
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

export function toMoney(byCurrency: Map<string, number> | Record<string, number>): Money[] {
  const entries = byCurrency instanceof Map ? [...byCurrency] : Object.entries(byCurrency);
  return entries
    .filter(([, v]) => v !== 0)
    .map(([currency, amountMinor]) => ({ currency, amountMinor }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

/** Quem deve a quem num grupo, por moeda. Com simplificação, o número de pagamentos é reduzido. */
export function groupDebts(rows: LedgerRow[], simplify: boolean): DebtDto[] {
  const out: DebtDto[] = [];
  for (const [currency, list] of groupBy(rows, (r) => r.currency)) {
    const payments = simplify ? list.filter(r => r.settlementId) : [];
    let debts: Debt[];
    if (!simplify) {
      debts = sumDebts([...groupBy(list, r => r.expenseId).values()].flatMap(expenseDebts));
    } else if (payments.length) {
      const original = simplifyDebts(netByUser(list.filter(r => !r.settlementId)));
      const paid = [...groupBy(payments, r => r.settlementId!).values()].flatMap(expenseDebts);
      debts = sumDebts([...original, ...paid]);
    } else {
      debts = simplifyDebts(netByUser(list));
    }
    for (const d of debts) out.push({ ...d, currency });
  }
  return out;
}

/** Líquido de cada pessoa num conjunto de partes, por moeda. */
export function netsByUser(rows: LedgerRow[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const byCur = out.get(r.userId) ?? new Map<string, number>();
    byCur.set(r.currency, (byCur.get(r.currency) ?? 0) + r.paid - r.owed);
    out.set(r.userId, byCur);
  }
  return out;
}

/** Saldo de `me` com uma pessoa, num contexto (grupo ou fora de grupo) e numa moeda. */
export type PairBalance = { otherId: string; groupId: string | null; currency: string; amountMinor: number };

/**
 * O que cada pessoa deve a `me` (positivo) ou `me` deve a ela (negativo), aberto por
 * contexto e moeda. Em grupo com simplificação ligada, vale a dívida simplificada.
 */
export async function pairBalances(db: Db, me: string): Promise<PairBalance[]> {
  const rows = await rowsInvolving(db, me);
  // Todas as pessoas do grupo contam no acerto direto. Uma consulta agregada evita
  // uma ida ao banco por grupo e não depende do limite da lista de despesas.
  const mine = db.select({ id: groupMembers.groupId }).from(groupMembers).where(eq(groupMembers.userId, me));
  const totals = await db.select({
    groupId: groups.id, currency: expenses.currencyCode, userId: shares.userId, settlementId,
    paid: sql<number>`sum(${shares.paidMinor})`, owed: sql<number>`sum(${shares.owedMinor})`,
  }).from(groups).innerJoin(expenses, eq(expenses.groupId, groups.id)).innerJoin(shares, eq(shares.expenseId, expenses.id))
    .where(and(or(inArray(groups.id, mine), inArray(groups.id,db.select({id:departures.groupId}).from(departures).where(eq(departures.userId,me)))), eq(groups.simplifyByDefault, true), isNull(groups.deletedAt), isNull(expenses.deletedAt)))
    .groupBy(groups.id, expenses.currencyCode, shares.userId, settlementId);
  const simplified = groupBy(totals.map((row) => ({ ...row, expenseId: "" })), (r) => r.groupId);

  const out: PairBalance[] = [];
  const push = (groupId: string | null, debts: DebtDto[]) => {
    for (const d of debts) {
      if (d.to === me) out.push({ otherId: d.from, groupId, currency: d.currency, amountMinor: d.amount });
      else if (d.from === me) out.push({ otherId: d.to, groupId, currency: d.currency, amountMinor: -d.amount });
    }
  };

  for (const [key, list] of groupBy(rows, (r) => r.groupId ?? "")) {
    const groupId = key === "" ? null : key;
    const net = groupId ? simplified.get(groupId) : undefined;
    push(groupId, net ? groupDebts(net, true) : groupDebts(list, false));
  }
  return out;
}

/* ---------- Despesas ---------- */

export function toExpenseDto(e: ExpenseRow, expenseShares: { userId: string; paidMinor: number; owedMinor: number }[]): ExpenseDto {
  let split: ExpenseDto["split"] = null;
  if (e.splitInput) {
    try {
      split = JSON.parse(e.splitInput) as ExpenseDto["split"];
    } catch {
      split = null;
    }
  }
  return {
    id: e.id,
    guid: e.guid,
    groupId: e.groupId,
    description: e.description,
    costMinor: e.costMinor,
    currencyCode: e.currencyCode,
    date: e.date,
    categoryId: e.categoryId,
    notes: e.notes,
    isPayment: e.isPayment,
    splitType: e.splitType,
    split,
    shares: expenseShares
      .map((s) => ({ userId: s.userId, paidMinor: s.paidMinor, owedMinor: s.owedMinor }))
      .sort((a, b) => (a.userId < b.userId ? -1 : 1)),
    repeatInterval: e.repeatInterval,
    nextRepeatDate: e.nextRepeatDate,
    repeatOf: e.repeatOf,
    hasReceipt: e.receiptKey !== null,
    createdBy: e.createdBy,
    updatedBy: e.updatedBy,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    deletedAt: e.deletedAt,
    version: e.version,
  };
}

/** Monta os DTOs de uma lista de despesas, buscando as partes de todas de uma vez. */
export async function expensesWithShares(db: Db, rows: ExpenseRow[]): Promise<ExpenseDto[]> {
  if (rows.length === 0) return [];
  const all: { expenseId: string; userId: string; paidMinor: number; owedMinor: number }[] = [];
  const ids = rows.map((r) => r.id);
  // o D1 limita a 100 parâmetros por consulta
  for (let i = 0; i < ids.length; i += 90) {
    all.push(...(await db.select().from(shares).where(inArray(shares.expenseId, ids.slice(i, i + 90)))));
  }
  const byExpense = groupBy(all, (s) => s.expenseId);
  return rows.map((e) => toExpenseDto(e, byExpense.get(e.id) ?? []));
}

export async function peopleByIds(db: Db, ids: Iterable<string>): Promise<Person[]> {
  const unique = [...new Set(ids)];
  const out: Person[] = [];
  for (let i = 0; i < unique.length; i += 90) {
    const rows = await db.select().from(users).where(inArray(users.id, unique.slice(i, i + 90)));
    out.push(...rows.map(toPerson));
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/* ---------- Grupos ---------- */

export async function isMember(db: Db, groupId: string, userId: string): Promise<boolean> {
  const rows = await db
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);
  return rows.length > 0;
}

export async function memberIds(db: Db, groupId: string): Promise<string[]> {
  const rows = await db.select({ userId: groupMembers.userId }).from(groupMembers).where(eq(groupMembers.groupId, groupId));
  return rows.map((r) => r.userId);
}

export async function memberCounts(db: Db, groupIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (groupIds.length === 0) return out;
  const rows = await db
    .select({ groupId: groupMembers.groupId, n: sql<number>`count(*)` })
    .from(groupMembers)
    .where(inArray(groupMembers.groupId, groupIds))
    .groupBy(groupMembers.groupId);
  for (const r of rows) out.set(r.groupId, r.n);
  return out;
}

/** Nomes dos participantes de cada grupo, menos `exceptUserId`, em ordem alfabética. */
export async function memberNamesByGroup(db: Db, groupIds: string[], exceptUserId: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (groupIds.length === 0) return out;
  const rows = await db
    .select({ groupId: groupMembers.groupId, userId: groupMembers.userId, name: users.name })
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(inArray(groupMembers.groupId, groupIds))
    .orderBy(users.name);
  for (const r of rows) {
    if (r.userId === exceptUserId) continue;
    out.set(r.groupId, [...(out.get(r.groupId) ?? []), r.name]);
  }
  return out;
}
