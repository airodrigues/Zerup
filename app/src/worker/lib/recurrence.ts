import { and, eq, isNotNull, isNull, lte, ne } from "drizzle-orm";
import { dayOf, dueOccurrences } from "../../shared/recurrence";
import { getDb } from "../db/client";
import { expenses, groups, shares } from "../db/schema";
import { recordActivity } from "./activity";
import { newId, now } from "./ids";
import { memberIds } from "./ledger";

/** Hoje em Brasília, como AAAA-MM-DD: é o calendário de quem usa o app. */
export function todayInBrazil(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(date);
}

/**
 * Gera as ocorrências vencidas das despesas recorrentes. Pode rodar quantas vezes
 * for: cada ocorrência tem um `guid` derivado da despesa original e da data, então
 * nunca é criada duas vezes. Devolve quantas despesas criou.
 */
export async function runRecurrences(env: Env, todayISO: string): Promise<number> {
  const db = getDb(env);
  const due = await db
    .select({ e: expenses, groupDeletedAt: groups.deletedAt, groupName: groups.name })
    .from(expenses)
    .leftJoin(groups, eq(groups.id, expenses.groupId))
    .where(
      and(
        isNull(groups.closedAt),
        ne(expenses.repeatInterval, "never"),
        isNull(expenses.deletedAt),
        isNotNull(expenses.nextRepeatDate),
        lte(expenses.nextRepeatDate, todayISO),
      ),
    );

  let created = 0;
  for (const { e, groupDeletedAt, groupName } of due) {
    if (groupDeletedAt !== null || !e.nextRepeatDate) continue;
    const { dates, next } = dueOccurrences(e.nextRepeatDate, todayISO, e.repeatInterval, dayOf(e.date));
    const template = await db.select().from(shares).where(eq(shares.expenseId, e.id));
    const recipients = new Set(template.map((s) => s.userId));
    if (e.groupId) {
      for (const m of await memberIds(db, e.groupId)) recipients.add(m);
    }

    for (const date of dates) {
      const guid = `rec-${e.id}-${date}`;
      const exists = (await db.select({ id: expenses.id }).from(expenses).where(eq(expenses.guid, guid)).limit(1))[0];
      if (exists) continue;
      const id = newId();
      const t = now();
      await db.batch([
        db.insert(expenses).values({
          id,
          guid,
          groupId: e.groupId,
          description: e.description,
          costMinor: e.costMinor,
          currencyCode: e.currencyCode,
          date,
          categoryId: e.categoryId,
          notes: e.notes,
          splitType: e.splitType,
          splitInput: e.splitInput,
          creationMethod: "recurring",
          repeatOf: e.id,
          createdBy: e.createdBy,
          createdAt: t,
          updatedAt: t,
        }),
        ...template.map((s) =>
          db.insert(shares).values({ expenseId: id, userId: s.userId, paidMinor: s.paidMinor, owedMinor: s.owedMinor }),
        ),
      ]);
      await recordActivity(db, {
        actorId: e.createdBy,
        kind: "expense_created",
        recipients,
        expenseId: id,
        groupId: e.groupId,
        data: { description: e.description, costMinor: e.costMinor, currency: e.currencyCode, ...(groupName ? { groupName } : {}) },
      }, { env });
      created++;
    }
    await db.update(expenses).set({ nextRepeatDate: next }).where(eq(expenses.id, e.id));
  }
  return created;
}
