import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { Hono } from "hono";
import { DEFAULT_CATEGORY, PAYMENT_CATEGORY } from "../../shared/categories";
import { formatMoney } from "../../shared/money";
import { pixCode, pixSchema, type PixPayment } from "../../shared/pix";
import { firstOccurrenceAfter } from "../../shared/recurrence";
import {
  expenseInputSchema,
  paymentInputSchema,
  settleAllSchema,
  type ActivityKind,
  type ExpenseList,
} from "../../shared/schemas";
import { computeSplit, validatePaid, type SplitError } from "../../shared/split";
import { requireUser } from "../auth/middleware";
import { activity, departures, reports, users, revisions, expenses, groups, groupMembers, shares, type ExpenseRow } from "../db/schema";
import { fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { newId, now, sha256Hex } from "../lib/ids";
import { recordActivity } from "../lib/activity";
import { reserve } from "../lib/usage";
import { pushCtx } from "../lib/push";
import { todayInBrazil } from "../lib/recurrence";
import { groupDebts, rowsOfGroup, expensesWithShares, isMember, memberIds, pairBalances, peopleByIds } from "../lib/ledger";
import { areFriends, removedBy } from "../lib/people";

export const expenseRoutes = new Hono<AppEnv>();
expenseRoutes.use(requireUser);

type ShareValues = { userId: string; paidMinor: number; owedMinor: number };

const LIST_LIMIT = 300;

function splitMessage(error: SplitError, diff: number | undefined, currency: string, what: "pago" | "dividido"): string {
  const money = (n: number) => formatMoney(Math.abs(n), currency);
  switch (error) {
    case "no_people":
      return what === "pago" ? "Diga quem pagou." : "Escolha pelo menos uma pessoa para dividir.";
    case "sum_mismatch":
      return (diff ?? 0) > 0
        ? `Faltam ${money(diff!)} para fechar o valor ${what}.`
        : `O valor ${what} passa do total em ${money(diff ?? 0)}.`;
    case "percent_mismatch": {
      const pct = (Math.abs(diff ?? 0) / 100).toLocaleString("pt-BR");
      return (diff ?? 0) > 0 ? `Faltam ${pct}% para fechar 100%.` : `Os percentuais passam de 100% em ${pct}%.`;
    }
    case "adjustment_exceeds":
      return "Os ajustes somam mais do que o total da despesa.";
    case "negative":
      return "Há um valor negativo ou quebrado na divisão.";
    case "invalid_cost":
      return "O valor da despesa precisa ser maior que zero.";
  }
}

/**
 * Confere o contexto: em grupo, todos precisam ser membros; fora de grupo, quem
 * lança precisa participar e os demais precisam ser amigos dele.
 */
export async function checkContext(c: Ctx, groupId: string | null, participantIds: string[], payment = false) {
  const db = c.var.db;
  const me = c.var.user.id;
  if (groupId !== null) {
    const g = (await db.select().from(groups).where(eq(groups.id, groupId)).limit(1))[0];
    const former = payment ? await db.select().from(departures).where(eq(departures.groupId,groupId)) : [];
    const left = new Set(former.map(p => p.userId));
    if (!g || (!left.has(me) && !await isMember(db, groupId, me))) fail("not_found", "Grupo não encontrado.");
    if (g.deletedAt !== null) fail("gone", "Este grupo foi excluído.");
    if (g.closedAt !== null && !payment) fail("conflict", "Reabra a conta para alterar as despesas.");
    const members = new Set(await memberIds(db, groupId));
    if (payment && participantIds.some(id => left.has(id)) && !participantIds.includes(me)) fail("forbidden", "Acerto privado.");
    if (!participantIds.every((id) => members.has(id) || left.has(id))) fail("invalid", "Há alguém na despesa que não está no grupo.");
    return g;
  }
  if (!participantIds.includes(me)) fail("invalid", "Fora de grupo, você precisa fazer parte da despesa.");
  if (participantIds.length < 2) fail("invalid", "Uma despesa precisa de pelo menos duas pessoas.");
  const closed = await removedBy(db, me);
  for (const id of participantIds) {
    if (id === me) continue;
    // Quem me removeu ainda pode ter um saldo comigo, e esse acerto precisa continuar possível.
    const allowed = closed.has(id)
      ? payment && (await pairBalances(db, me)).some((p) => p.otherId === id && p.groupId === null && p.amountMinor !== 0)
      : await areFriends(db, me, id);
    if (!allowed) fail("invalid", "Há alguém na despesa que não está na sua lista de amigos.");
  }
}

export async function loadVisible(c: Ctx, id: string): Promise<{ expense: ExpenseRow; shareRows: ShareValues[] }> {
  const db = c.var.db;
  const me = c.var.user.id;
  const e = (await db.select().from(expenses).where(eq(expenses.id, id)).limit(1))[0];
  if (!e) fail("not_found", "Despesa não encontrada.");
  const shareRows = await db.select().from(shares).where(eq(shares.expenseId, id));
  const involved = shareRows.some((s) => s.userId === me);
  const visible = e.groupId === null ? involved :
    (e.isPayment ? involved : await isMember(db, e.groupId, me));
  if (!visible) fail("not_found", "Despesa não encontrada.");
  return { expense: e, shareRows };
}

/** Fora de grupo, quem foi removido por alguém da despesa só consulta o histórico. */
export async function ensureNotRemoved(c: Ctx, expense: ExpenseRow, shareRows: { userId: string }[]) {
  if (expense.groupId !== null) return;
  const closed = await removedBy(c.var.db, c.var.user.id);
  if (shareRows.some((s) => closed.has(s.userId))) fail("forbidden", "Você não pode mais alterar esta despesa.");
}

/** Avisa no feed todos os envolvidos na despesa e, se for de grupo, os membros do grupo. */
export async function announce(
  c: Ctx,
  expenseId: string,
  kind: ActivityKind,
  extra: { text?: string } = {},
  alsoNotify: string[] = [],
): Promise<void> {
  const db = c.var.db;
  const e = (await db.select().from(expenses).where(eq(expenses.id, expenseId)).limit(1))[0];
  if (!e) return;
  const shareRows = await db.select({ userId: shares.userId }).from(shares).where(eq(shares.expenseId, expenseId));
  const recipients = new Set([...shareRows.map((s) => s.userId), ...alsoNotify]);
  let groupName: string | undefined;
  if (e.groupId) {
    if (!e.isPayment) for (const m of await memberIds(db, e.groupId)) recipients.add(m);
    groupName = (await db.select({ name: groups.name }).from(groups).where(eq(groups.id, e.groupId)))[0]?.name;
  }
  await recordActivity(db, {
    actorId: c.var.user.id,
    kind,
    recipients,
    expenseId,
    groupId: e.groupId,
    data: { description: e.description, costMinor: e.costMinor, currency: e.currencyCode, groupName, ...extra },
  }, pushCtx(c));
}

async function reply(c: Ctx, id: string) {
  const { expense, shareRows } = await loadVisible(c, id);
  const dto = (await expensesWithShares(c.var.db, [expense]))[0]!;
  const people = await peopleByIds(c.var.db, [...shareRows.map((s) => s.userId), expense.createdBy]);
  const history = await c.var.db.select({ name: users.name, at: revisions.at, version: revisions.version, previous: revisions.previous })
    .from(revisions).innerJoin(users, eq(users.id, revisions.editor)).where(eq(revisions.expenseId, id)).orderBy(desc(revisions.version));
  return c.json({ expense: dto, people, history: history.map(h => ({ ...h, previous: JSON.parse(h.previous) })) });
}

/** Mesmo `guid` de novo é reenvio: devolve a despesa que já existe em vez de duplicar. */
async function existingByGuid(c: Ctx, guid: string): Promise<ExpenseRow | null> {
  const e = (await c.var.db.select().from(expenses).where(eq(expenses.guid, guid)).limit(1))[0];
  if (!e) return null;
  if (e.createdBy !== c.var.user.id) fail("conflict", "Identificador de despesa já usado.");
  return e;
}

/** Despesas são coletivas. Acertos individuais ficam entre as partes. */
export function visiblePayment(c: Ctx) {
  const mine = c.var.db.select({ id: shares.expenseId }).from(shares).where(eq(shares.userId, c.var.user.id));
  return or(eq(expenses.isPayment, false), inArray(expenses.id, mine));
}

expenseRoutes.get("/", async (c) => {
  const db = c.var.db;
  const me = c.var.user.id;
  const groupId = c.req.query("groupId");
  const friendId = c.req.query("friendId");
  const withDeleted = c.req.query("deleted") === "1";
  const mine = db.select({ id: shares.expenseId }).from(shares).where(eq(shares.userId, me));

  let where;
  if (groupId) {
    if (!(await isMember(db, groupId, me))) fail("not_found", "Grupo não encontrado.");
    const date = c.req.query("date");
    where = and(eq(expenses.groupId, groupId), date ? eq(expenses.date, date) : undefined);
  } else if (friendId) {
    const theirs = db.select({ id: shares.expenseId }).from(shares).where(eq(shares.userId, friendId));
    where = and(inArray(expenses.id, mine), inArray(expenses.id, theirs));
  } else {
    where = inArray(expenses.id, mine);
  }

  if (!groupId) {
    const memberships = db.select({ id: groupMembers.groupId }).from(groupMembers).where(eq(groupMembers.userId, me));
    where = and(where, or(isNull(expenses.groupId), inArray(expenses.groupId, memberships)));
  }
  const rows = await db
    .select({ expense: expenses, groupDeletedAt: groups.deletedAt })
    .from(expenses)
    .leftJoin(groups, eq(groups.id, expenses.groupId))
    .where(and(where, withDeleted ? undefined : isNull(expenses.deletedAt), visiblePayment(c)))
    .orderBy(desc(expenses.date), desc(expenses.createdAt))
    .limit(LIST_LIMIT);

  // despesa de grupo excluído só aparece quando o próprio grupo é consultado
  const visible = rows.filter((r) => groupId || r.groupDeletedAt === null).map((r) => r.expense);
  const list = await expensesWithShares(db, visible);
  const ids = new Set<string>();
  for (const e of list) {
    ids.add(e.createdBy);
    for (const s of e.shares) ids.add(s.userId);
  }
  const body: ExpenseList = { expenses: list, people: await peopleByIds(db, ids), truncated: rows.length === LIST_LIMIT };
  return c.json(body);
});

expenseRoutes.post("/", async (c) => {
  const account = c.req.header("X-Zerup-Account");
  if (account && account !== c.var.user.id) return c.json({error:"unauthorized",message:"A conta mudou."},412);
  const body = await readBody(c, expenseInputSchema);
  const again = await existingByGuid(c, body.guid);
  if (again) return reply(c, again.id);

  const paid = validatePaid(body.costMinor, body.paid);
  if (!paid.ok) fail("invalid", splitMessage(paid.error, paid.diffMinor, body.currencyCode, "pago"), { field: "paid" });
  const split = computeSplit(body.costMinor, body.split);
  if (!split.ok) fail("invalid", splitMessage(split.error, split.diffMinor, body.currencyCode, "dividido"), { field: "split" });

  const participants = [...new Set([...Object.keys(paid.paid), ...Object.keys(split.owed)])];
  const groupId = body.groupId ?? null;
  await checkContext(c, groupId, participants);

  const db = c.var.db;
  const t = now();
  const id = newId();
  await db.batch([
    db.insert(expenses).values({
      id,
      guid: body.guid,
      groupId,
      description: body.description,
      costMinor: body.costMinor,
      currencyCode: body.currencyCode,
      date: body.date,
      categoryId: body.categoryId ?? DEFAULT_CATEGORY,
      notes: body.notes?.trim() || null,
      splitType: body.split.type,
      splitInput: JSON.stringify(body.split),
      repeatInterval: body.repeatInterval ?? "never",
      nextRepeatDate: firstOccurrenceAfter(body.date, body.repeatInterval ?? "never", todayInBrazil()),
      createdBy: c.var.user.id,
      createdAt: t,
      updatedAt: t,
    }),
    ...participants.map((userId) =>
      db.insert(shares).values({
        expenseId: id,
        userId,
        paidMinor: paid.paid[userId] ?? 0,
        owedMinor: split.owed[userId] ?? 0,
      }),
    ),
    ...(groupId ? [db.update(groups).set({ updatedAt: t }).where(eq(groups.id, groupId))] : []),
  ]);
  await announce(c, id, "expense_created");
  return reply(c, id);
});

expenseRoutes.get("/:id", (c) => reply(c, c.req.param("id")));

expenseRoutes.put("/:id", async (c) => {
  const id = c.req.param("id");
  const { expense, shareRows: before } = await loadVisible(c, id);
  if (expense.deletedAt !== null) fail("gone", "Esta despesa foi excluída. Restaure para poder editar.");
  if (expense.isPayment) fail("invalid", "Acerto não é editável.");
  await ensureNotRemoved(c, expense, before);
  const body = await readBody(c, expenseInputSchema);
  if (body.version === undefined) fail("invalid", "Faltou a versão da despesa.");
  if (body.version !== expense.version) {
    fail("conflict", "Alguém alterou esta despesa enquanto você editava. Confira e tente de novo.");
  }

  const paid = validatePaid(body.costMinor, body.paid);
  if (!paid.ok) fail("invalid", splitMessage(paid.error, paid.diffMinor, body.currencyCode, "pago"), { field: "paid" });
  const split = computeSplit(body.costMinor, body.split);
  if (!split.ok) fail("invalid", splitMessage(split.error, split.diffMinor, body.currencyCode, "dividido"), { field: "split" });
  const participants = [...new Set([...Object.keys(paid.paid), ...Object.keys(split.owed)])];
  // o contexto (grupo ou fora de grupo) não muda na edição
  await checkContext(c, expense.groupId, participants);

  const db = c.var.db;
  const me = c.var.user.id;
  const t = now();
  const next = expense.version + 1;
  // Repetição: se intervalo e data não mudaram, a agenda fica como está. Se mudaram, a próxima
  // ocorrência é a primeira depois de hoje; recalcular a partir da data original faria o
  // agendador criar de uma vez todas as ocorrências "atrasadas" do novo ritmo.
  const repeatInterval = body.repeatInterval ?? expense.repeatInterval;
  const sameSchedule = repeatInterval === expense.repeatInterval && body.date === expense.date;
  const nextRepeatDate = sameSchedule ? expense.nextRepeatDate : firstOccurrenceAfter(body.date, repeatInterval, todayInBrazil());
  // Edição atômica, em SQL direto no D1: as partes só são trocadas se a linha da despesa
  // foi mesmo atualizada por esta requisição. Se outra edição ganhou a corrida, o UPDATE
  // não casa, o guarda `won` fica falso e nada mais muda.
  const d1 = c.env.DB;
  const won = "EXISTS (SELECT 1 FROM expenses WHERE id = ?1 AND version = ?2 AND updated_at = ?3 AND updated_by = ?4)";
  await d1.batch([
    d1
      .prepare(
        `UPDATE expenses SET description = ?1, cost_minor = ?2, currency_code = ?3, date = ?4, category_id = ?5,
           notes = ?6, split_type = ?7, split_input = ?8, updated_by = ?9, updated_at = ?10, version = ?11,
           repeat_interval = ?14, next_repeat_date = ?15
         WHERE id = ?12 AND version = ?13`,
      )
      .bind(
        body.description,
        body.costMinor,
        body.currencyCode,
        body.date,
        body.categoryId ?? expense.categoryId,
        body.notes?.trim() || null,
        body.split.type,
        JSON.stringify(body.split),
        me,
        t,
        next,
        id,
        body.version,
        repeatInterval,
        nextRepeatDate,
      ),
    d1.prepare("INSERT INTO expense_revisions (expense_id,version,at,editor,previous) SELECT ?1,?2,?3,?4,?5 WHERE " + won)
      .bind(id, next, t, me, JSON.stringify({ description: expense.description, costMinor: expense.costMinor, currency: expense.currencyCode, date: expense.date, shares: before })),
    d1.prepare(`DELETE FROM shares WHERE expense_id = ?1 AND ${won}`).bind(id, next, t, me),
    ...participants.map((userId) =>
      d1
        .prepare(`INSERT INTO shares (expense_id, user_id, paid_minor, owed_minor) SELECT ?1, ?5, ?6, ?7 WHERE ${won}`)
        .bind(id, next, t, me, userId, paid.paid[userId] ?? 0, split.owed[userId] ?? 0),
    ),
  ]);

  const after = (await db.select().from(expenses).where(eq(expenses.id, id)))[0]!;
  if (after.version !== next || after.updatedAt !== t || after.updatedBy !== me) {
    fail("conflict", "Alguém alterou esta despesa enquanto você editava. Confira e tente de novo.");
  }
  // quem foi tirado da despesa nesta edição também precisa ficar sabendo
  await announce(c, id, "expense_updated", {}, before.map((s) => s.userId));
  return reply(c, id);
});

async function setDeleted(c: Ctx, deleted: boolean) {
  const id = c.req.param("id") ?? "";
  const { expense, shareRows } = await loadVisible(c, id);
  if (expense.isPayment && expense.createdBy !== c.var.user.id) fail("forbidden","Só quem registrou o recebimento pode desfazê-lo.");
  await ensureNotRemoved(c, expense, shareRows);
  const t = now();
  if ((expense.deletedAt !== null) !== deleted) {
    if (expense.groupId) {
      // Enquanto o lançamento estava na lixeira, o grupo ou um participante pode ter sido removido.
      const group = await checkContext(c, expense.groupId, shareRows.map((row) => row.userId), expense.isPayment);
      if (group?.closedAt && (!deleted || expense.createdAt <= group.closedAt)) fail("conflict", "Reabra a conta para alterar este lançamento.");
    }
    await c.var.db
      .update(expenses)
      .set({
        deletedAt: deleted ? t : null,
        deletedBy: deleted ? c.var.user.id : null,
        updatedAt: t,
        version: sql`${expenses.version} + 1`,
      })
      .where(eq(expenses.id, id));
    await announce(c, id, deleted ? "expense_deleted" : "expense_restored");
  }
  return reply(c, id);
}

expenseRoutes.delete("/:id", (c) => setDeleted(c, true));
expenseRoutes.post("/:id/restore", (c) => setDeleted(c, false));

/* ---------- Acertos ---------- */

export const paymentRoutes = new Hono<AppEnv>();
paymentRoutes.use(requireUser);

/** Acerto: `from` entregou dinheiro a `to`. É gravado como despesa em que `from` pagou e `to` deve. */
paymentRoutes.post("/", async (c) => {
  const body = await readBody(c, paymentInputSchema);
  const again = await existingByGuid(c, body.guid);
  if (again) {
    if (!again.isPayment) fail("conflict","Identificador de despesa já usado.");
    const mine = await c.var.db.select().from(shares).where(and(eq(shares.expenseId,again.id),eq(shares.userId,c.var.user.id)));
    return mine.length ? reply(c,again.id) : c.json({recorded:true});
  }
  if (body.fromUserId === body.toUserId) fail("invalid", "Quem paga e quem recebe precisam ser pessoas diferentes.");

  const groupId = body.groupId ?? null;
  const g = await checkContext(c, groupId, [body.fromUserId, body.toUserId], true);
  const parties = await c.var.db.select().from(users).where(inArray(users.id,[body.fromUserId,body.toUserId]));
  const manual = parties.some(p => !p.accountId);
  const actor = c.var.user.id;
  if (![body.fromUserId, body.toUserId].includes(actor) && !(manual && g?.createdBy === actor)) {
    fail("forbidden", "Você precisa participar do acerto.");
  }
  const db = c.var.db;
  const formerParty = g && (await db.select().from(departures).where(and(eq(departures.groupId,g.id),inArray(departures.userId,[body.fromUserId,body.toUserId])))).length > 0;
  if (g && (g.closedAt || formerParty)) {
    const debts = groupDebts(await rowsOfGroup(db, g.id), g.simplifyByDefault);
    if (!debts.some(d => d.from === body.fromUserId && d.to === body.toUserId && d.currency === body.currencyCode && d.amount >= body.amountMinor)) {
      fail("conflict", "Este pagamento não corresponde ao saldo em aberto. Confira os acertos.");
    }
  }
  const pending = await db.select().from(reports).where(and(eq(reports.payer,body.fromUserId),
    eq(reports.creditor,body.toUserId),eq(reports.currency,body.currencyCode),eq(reports.status,"pending"),
    groupId ? eq(reports.groupId,groupId) : isNull(reports.groupId)));
  if (pending[0]?.guid === body.guid) return c.json({ pending:true,id:pending[0].id },202);
  if (pending.length) fail("conflict","Já há um pagamento aguardando confirmação. Confira em Grupos.");
  if (!manual && actor === body.fromUserId) {
    const id = await reportPayment(c,body);
    return c.json({ pending:true,id },202);
  }
  const t = Math.max(now(), (g?.closedAt ?? 0) + 1);
  const id = newId();
  await db.batch([
    db.insert(expenses).values({
      id,
      guid: body.guid,
      groupId,
      description: "Acerto",
      costMinor: body.amountMinor,
      currencyCode: body.currencyCode,
      date: body.date,
      categoryId: PAYMENT_CATEGORY,
      notes: body.notes?.trim() || null,
      isPayment: true,
      splitType: "payment",
      createdBy: c.var.user.id,
      createdAt: t,
      updatedAt: t,
    }),
    db.insert(shares).values({ expenseId: id, userId: body.fromUserId, paidMinor: body.amountMinor, owedMinor: 0 }),
    db.insert(shares).values({ expenseId: id, userId: body.toUserId, paidMinor: 0, owedMinor: body.amountMinor }),
    ...(groupId ? [db.update(groups).set({ updatedAt: t }).where(eq(groups.id, groupId))] : []),
  ]);
  await announce(c, id, "payment_created");
  if (manual && ![body.fromUserId,body.toUserId].includes(actor)) return c.json({ recorded:true });
  return reply(c, id);
});

/**
 * Pix de um saldo em aberto entre quem pede e `otherId`, no grupo ou fora dele. A chave só sai
 * para uma das duas partes e com o valor exato da dívida. Antes do fechamento, quem recebe
 * precisa ter permitido.
 */
paymentRoutes.post("/pix", async (c) => {
  const body = await readBody(c, z.object({
    otherId: z.string().max(64), groupId: z.string().max(64).nullable(),
    amountMinor: z.number().int().positive(), receiving: z.boolean(),
  }));
  const db = c.var.db;
  const me = c.var.user.id;
  const signed = body.receiving ? body.amountMinor : -body.amountMinor;
  const owed = (await pairBalances(db, me)).some((p) =>
    p.otherId === body.otherId && p.groupId === body.groupId && p.currency === "BRL" && p.amountMinor === signed);
  if (!owed) fail("conflict", "O saldo mudou. Atualize os acertos.");
  c.header("Cache-Control", "no-store");
  const [receiver] = await db.select({ name: users.name, pix: users.pix }).from(users).where(eq(users.id, body.receiving ? me : body.otherId));
  if (!receiver?.pix) return c.json<PixPayment>(null);
  const pix = pixSchema.parse(JSON.parse(receiver.pix));
  if (!body.receiving && !pix.anytime) {
    const [group] = body.groupId ? await db.select({ closedAt: groups.closedAt }).from(groups).where(eq(groups.id, body.groupId)) : [];
    if (!group?.closedAt) return c.json<PixPayment>({ onlyClosed: true });
  }
  return c.json<PixPayment>({ key: pix.key, code: pixCode(pix, receiver.name, body.amountMinor) });
});

/**
 * Acertar tudo com uma pessoa: um acerto para cada contexto (fora de grupo e cada
 * grupo) e moeda em que haja saldo entre os dois, deixando o saldo total em zero.
 */
paymentRoutes.post("/settle-all", async (c) => {
  const body = await readBody(c, settleAllSchema);
  const db = c.var.db;
  const me = c.var.user.id;
  // Leia a marca antes do saldo para não combinar um saldo antigo com a marca
  // de um acerto que terminou enquanto a segunda requisição estava em andamento.
  const mine = db.select({ id: shares.expenseId }).from(shares).where(eq(shares.userId, me));
  const theirs = db.select({ id: shares.expenseId }).from(shares).where(eq(shares.userId, body.friendId));
  const latest = await db
    .select({ at: sql<number>`coalesce(max(${expenses.updatedAt}), 0)`, n: sql<number>`count(*)` })
    .from(expenses)
    .where(and(inArray(expenses.id, mine), inArray(expenses.id, theirs)));
  const mark = `${latest[0]?.at ?? 0}:${latest[0]?.n ?? 0}`;
  const open = (await pairBalances(db, me)).filter((p) => p.otherId === body.friendId && p.amountMinor !== 0);
  if (open.length === 0) fail("invalid", "Vocês já estão quites.");

  const t = now();
  let created = 0;
  let pending = 0;
  const [other] = await db.select().from(users).where(eq(users.id,body.friendId));
  if ((await db.select().from(reports).where(and(eq(reports.status,"pending"),inArray(reports.payer,[me,body.friendId]),inArray(reports.creditor,[me,body.friendId])))).length)
    fail("conflict","Confira os pagamentos pendentes antes de acertar tudo.");
  for (const p of open) {
    const id = newId();
    // saldo positivo: a outra pessoa me deve, então é ela quem paga
    const from = p.amountMinor > 0 ? p.otherId : me;
    const to = p.amountMinor > 0 ? me : p.otherId;
    const amount = Math.abs(p.amountMinor);
    // O saldo tem sinais opostos para os dois usuários. A transferência é a mesma.
    const guid = `acerto-${(await sha256Hex(`${from}:${to}:${p.groupId ?? "-"}:${p.currency}:${amount}:${mark}`)).slice(0, 48)}`;
    if (from === me && other?.accountId) {
      await reportPayment(c,{guid,groupId:p.groupId,fromUserId:from,toUserId:to,amountMinor:amount,currencyCode:p.currency,date:body.date});
      pending++;
      continue;
    }
    const already = (await db.select({ id: expenses.id }).from(expenses).where(eq(expenses.guid, guid)).limit(1))[0];
    if (already) continue;
    try {
      await db.batch([
      db.insert(expenses).values({
        id,
        guid,
        groupId: p.groupId,
        description: "Acerto",
        costMinor: amount,
        currencyCode: p.currency,
        date: body.date,
        categoryId: PAYMENT_CATEGORY,
        isPayment: true,
        splitType: "payment",
        creationMethod: "settle_all",
        createdBy: me,
        createdAt: t,
        updatedAt: t,
      }),
      db.insert(shares).values({ expenseId: id, userId: from, paidMinor: amount, owedMinor: 0 }),
      db.insert(shares).values({ expenseId: id, userId: to, paidMinor: 0, owedMinor: amount }),
      db.update(reports).set({status:"confirmed",resolvedAt:t}).where(and(eq(reports.guid,guid),eq(reports.status,"pending"))),
      ]);
    } catch (err) {
      // perdeu a corrida para o mesmo acerto feito por outra requisição: já está acertado
      if (String(err).includes("UNIQUE")) continue;
      throw err;
    }
    await announce(c, id, "payment_created");
    created++;
  }
  return c.json({ created, pending });
});

async function reportPayment(c: Ctx, body: z.infer<typeof paymentInputSchema>) {
  const id = newId();
  // Cada aviso notifica o credor: informar e cancelar em série não pode virar insistência.
  await reserve(c, "report:" + body.fromUserId + ":" + body.toUserId, 20, 24 * 3600000);
  const previous = (await c.var.db.select().from(reports).where(eq(reports.guid,body.guid)))[0];
  if (previous && body.guid.startsWith("acerto-") && previous.payer===body.fromUserId && ["cancelled","disputed"].includes(previous.status)) {
    body = {...body,guid:newId()};
  }
  const inserted = await c.var.db.insert(reports).values({
    id, guid:body.guid, groupId:body.groupId ?? null, payer:body.fromUserId, creditor:body.toUserId,
    amount:body.amountMinor, currency:body.currencyCode, date:body.date, notes:body.notes ?? null,
    status:"pending", createdAt:now(),
  }).onConflictDoNothing().returning();
  if (!inserted.length) fail("conflict","Este pagamento já foi informado.");
  // Se o credor já registrou o mesmo acerto em paralelo, retire o aviso.
  const settled = await c.var.db.update(reports).set({status:"confirmed",resolvedAt:now()}).where(and(eq(reports.id,id),
    inArray(reports.guid,c.var.db.select({guid:expenses.guid}).from(expenses).where(eq(expenses.isPayment,true))))).returning();
  if (!settled.length) await noticePayment(c, inserted[0]!, "payment_reported");
  return id;
}

/** O aviso não leva `groupId`: quem saiu do grupo continua tendo o que receber e pagar. */
async function noticePayment(c: Ctx, p: typeof reports.$inferSelect, kind: "payment_reported" | "payment_disputed") {
  const [group] = p.groupId ? await c.var.db.select({ name: groups.name }).from(groups).where(eq(groups.id, p.groupId)) : [];
  await recordActivity(c.var.db, {
    actorId: c.var.user.id,
    kind,
    recipients: [kind === "payment_reported" ? p.creditor : p.payer],
    data: { costMinor: p.amount, currency: p.currency, report: p.id, ...(group ? { groupName: group.name } : {}) },
  }, pushCtx(c));
}

/** Pagamento respondido deixa de ser novidade. Cancelado, o aviso some: não há o que confirmar. */
async function closeNotice(c: Ctx, p: typeof reports.$inferSelect, cancelled: boolean) {
  const notice = and(eq(activity.kind, "payment_reported"), sql`json_extract(${activity.data}, '$.report') = ${p.id}`);
  if (cancelled) await c.var.db.delete(activity).where(and(notice, inArray(activity.userId, [p.payer, p.creditor])));
  else await c.var.db.update(activity).set({ readAt: now() }).where(and(notice, eq(activity.userId, c.var.user.id), isNull(activity.readAt)));
}

paymentRoutes.get("/reports", async c => {
  const me = c.var.user.id;
  const rows = await c.var.db.select().from(reports)
    .where(and(or(eq(reports.payer,me),eq(reports.creditor,me)),eq(reports.status,"pending")));
  const people = await peopleByIds(c.var.db, rows.flatMap(row => [row.payer,row.creditor]));
  const name = (id:string) => people.find(p => p.id===id)?.name;
  const contexts = rows.length ? await c.var.db.select({id:groups.id,name:groups.name}).from(groups)
    .where(inArray(groups.id,rows.flatMap(row => row.groupId ? [row.groupId] : []))) : [];
  return c.json(rows.map(row => ({
    id:row.id, incoming:me===row.creditor, other:name(me===row.creditor ? row.payer : row.creditor),
    amount:row.amount, currency:row.currency, date:row.date, group:contexts.find(g=>g.id===row.groupId)?.name,
  })));
});

paymentRoutes.post("/reports/:id", async c => {
  const db = c.var.db;
  const { status } = await readBody(c,z.object({status:z.enum(["confirmed","disputed","cancelled"])}));
  const [p] = await db.select().from(reports).where(eq(reports.id,c.req.param("id")));
  if (!p || c.var.user.id !== (status==="cancelled" ? p.payer : p.creditor))
    fail("not_found","Pagamento indisponível.");
  const condition = and(eq(reports.id,p.id),eq(reports.status,"pending"));
  if (p.status !== "pending") fail("conflict","Este pagamento já foi resolvido.");
  if (status !== "confirmed") {
    const result = await db.update(reports).set({status,resolvedAt:now()}).where(condition).returning();
    if (!result.length) fail("conflict","Este pagamento já foi resolvido.");
    await closeNotice(c, p, status==="cancelled");
    if (status==="disputed") await noticePayment(c, p, "payment_disputed");
    return c.json({ok:true});
  }
  const group = p.groupId ? (await db.select().from(groups).where(eq(groups.id,p.groupId)))[0] : null;
  if (group?.deletedAt) fail("gone","Grupo excluído.");
  if (group?.closedAt) {
    const debts = groupDebts(await rowsOfGroup(db, group.id),group.simplifyByDefault);
    if (!debts.some(d=>d.from===p.payer && d.to===p.creditor && d.currency===p.currency && d.amount>=p.amount))
      fail("conflict","O saldo mudou. Confira o pagamento antes de continuar.");
  }
  const t = Math.max(now(),(group?.closedAt ?? 0)+1);
  const id = newId();
  // O INSERT condicional e as duas partes formam uma transação. Uma corrida
  // com cancelamento ou segunda confirmação não pode gerar outro lançamento.
  const d1 = c.env.DB;
  const result = await d1.batch([
    d1.prepare(`INSERT INTO expenses (id,guid,group_id,description,cost_minor,currency_code,date,category_id,notes,is_payment,split_type,created_by,created_at,updated_at)
      SELECT ?,guid,group_id,'Acerto',amount,currency,date,?,notes,1,'payment',creditor,?,?
      FROM payment_reports WHERE id=? AND status='pending'`).bind(id,PAYMENT_CATEGORY,t,t,p.id),
    ...[p.payer,p.creditor].map(user => d1.prepare(`INSERT INTO shares (expense_id,user_id,paid_minor,owed_minor)
      SELECT id,?,?,? FROM expenses WHERE id=?`).bind(user,user===p.payer?p.amount:0,user===p.creditor?p.amount:0,id)),
    d1.prepare("UPDATE payment_reports SET status='confirmed',resolved_at=? WHERE id=? AND status='pending'").bind(t,p.id),
  ]);
  if (!result[0]?.meta.changes) fail("conflict","Este pagamento já foi resolvido.");
  await closeNotice(c, p, false);
  await announce(c,id,"payment_created");
  return reply(c,id);
});
