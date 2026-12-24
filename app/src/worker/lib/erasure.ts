import { and, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import type { ErasurePlan } from "../../shared/schemas";
import type { Db } from "../db/client";
import { groupMembers, groups, reports, users } from "../db/schema";
import { groupDebts, pairBalances, rowsOfGroup } from "./ledger";

/** Dos ids dados, quais têm conta. Contato só com nome não tem como conferir nem cobrar nada. */
async function withAccount(db: Db, ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 90) {
    const rows = await db.select({ id: users.id }).from(users)
      .where(and(inArray(users.id, unique.slice(i, i + 90)), isNotNull(users.accountId)));
    for (const r of rows) out.add(r.id);
  }
  return out;
}

/**
 * O que falta para a pessoa excluir a conta. Só prende o que afeta outra conta: grupo com
 * mais alguém precisa de novo responsável e dívida com outra conta precisa ser resolvida.
 * Grupo em que só ela tem acesso (`remove`) é excluído junto.
 */
export async function erasurePlan(db: Db, me: string): Promise<ErasurePlan & { removeIds: string[] }> {
  const owned = await db.select().from(groups).where(and(eq(groups.createdBy, me), isNull(groups.deletedAt)));
  const shared = new Set((await db.select({ id: groupMembers.groupId }).from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(and(eq(groups.createdBy, me), isNull(groups.deletedAt), ne(users.id, me), isNotNull(users.accountId)))).map((r) => r.id));
  const remove = owned.filter((g) => !shared.has(g.id));
  const removeIds = remove.map((g) => g.id);

  const open = (await pairBalances(db, me)).filter((p) => p.amountMinor !== 0);
  const accounts = await withAccount(db, open.map((p) => p.otherId));
  let balances = open.some((p) => accounts.has(p.otherId) || (p.groupId !== null && !removeIds.includes(p.groupId)));
  // Alguém com conta pode ter saído do grupo e ainda ter saldo com um contato que ficou.
  for (const g of remove) {
    if (balances) break;
    const debts = groupDebts(await rowsOfGroup(db, g.id), g.simplifyByDefault);
    const others = await withAccount(db, debts.flatMap((d) => [d.from, d.to]).filter((id) => id !== me));
    balances = others.size > 0;
  }
  const [pending] = await db.select({ id: reports.id }).from(reports)
    .where(and(eq(reports.status, "pending"), or(eq(reports.payer, me), eq(reports.creditor, me)))).limit(1);
  return {
    transfer: owned.filter((g) => shared.has(g.id)).map((g) => ({ id: g.id, name: g.name })),
    remove: remove.map((g) => g.name),
    removeIds,
    balances,
    reports: !!pending,
  };
}
