import { meterFor, reserve } from "../lib/usage";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { categoryOf } from "../../shared/categories";
import { toCsv } from "../../shared/csv";
import { currencyOf } from "../../shared/money";
import type { ReceiptSuggestion } from "../../shared/receipt";
import type { GroupTotals } from "../../shared/schemas";
import { requireUser } from "../auth/middleware";
import { expenses, groups, shares, users } from "../db/schema";
import { recordActivity } from "../lib/activity";
import { pushCtx } from "../lib/push";
import { fail, type AppEnv, type Ctx } from "../lib/http";
import { newId, now } from "../lib/ids";
import { expensesWithShares, isMember, memberIds, peopleByIds } from "../lib/ledger";
import { areFriends, canInvolve } from "../lib/people";
import { readReceipt } from "../lib/receipt-reader";
import { ensureNotRemoved, loadVisible, visiblePayment } from "./expenses";

export const extraRoutes = new Hono<AppEnv>();

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

const decimal = (minor: number, currency: string) => minor / 10 ** (currencyOf(currency)?.decimals ?? 2);

function csvResponse(c: Ctx, name: string, rows: (string | number)[][]) {
  const slug =
    name
      .normalize("NFD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase() || "planilha";
  return c.body(toCsv(rows), 200, {
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="zerup-${slug}.csv"`,
  });
}

async function memberGroup(c: Ctx) {
  const id = c.req.param("id") ?? "";
  const g = (await c.var.db.select().from(groups).where(eq(groups.id, id)).limit(1))[0];
  if (!g || (!(await isMember(c.var.db, id, c.var.user.id)))) fail("not_found", "Grupo não encontrado.");
  return g;
}

/* ---------- Exportar ---------- */

extraRoutes.get("/groups/:id/export.csv", requireUser, async (c) => {
  const g = await memberGroup(c);
  const db = c.var.db;
  const rows = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.groupId, g.id), isNull(expenses.deletedAt), visiblePayment(c)))
    .orderBy(asc(expenses.date), asc(expenses.createdAt));
  const list = await expensesWithShares(db, rows);
  const ids = new Set(await memberIds(db, g.id));
  for (const e of list) for (const s of e.shares) ids.add(s.userId);
  const people = await peopleByIds(db, ids);

  const table: (string | number)[][] = [["Data", "Descrição", "Categoria", "Moeda", "Valor", ...people.map((p) => p.name)]];
  const saldo = new Map<string, Map<string, number>>();
  for (const e of list) {
    const net = new Map(e.shares.map((s) => [s.userId, s.paidMinor - s.owedMinor]));
    const byPerson = saldo.get(e.currencyCode) ?? new Map<string, number>();
    for (const [u, v] of net) byPerson.set(u, (byPerson.get(u) ?? 0) + v);
    saldo.set(e.currencyCode, byPerson);
    table.push([
      e.date,
      e.isPayment ? "Acerto" : e.description,
      e.isPayment ? "Acerto" : categoryOf(e.categoryId).name,
      e.currencyCode,
      decimal(e.costMinor, e.currencyCode),
      ...people.map((p) => decimal(net.get(p.id) ?? 0, e.currencyCode)),
    ]);
  }
  for (const [currency, byPerson] of saldo) {
    table.push(["", "Saldo", "", currency, "", ...people.map((p) => decimal(byPerson.get(p.id) ?? 0, currency))]);
  }
  return csvResponse(c, g.name, table);
});

extraRoutes.get("/friends/:id/export.csv", requireUser, async (c) => {
  const db = c.var.db;
  const me = c.var.user;
  const friendId = c.req.param("id");
  const friend = (await db.select().from(users).where(eq(users.id, friendId)).limit(1))[0];
  if (!friend || friendId === me.id || !(await areFriends(db, me.id, friendId))) fail("not_found", "Pessoa não encontrada.");

  const mine = db.select({ id: shares.expenseId }).from(shares).where(eq(shares.userId, me.id));
  const theirs = db.select({ id: shares.expenseId }).from(shares).where(eq(shares.userId, friendId));
  const rows = await db
    .select({ e: expenses, groupName: groups.name, groupDeletedAt: groups.deletedAt })
    .from(expenses)
    .leftJoin(groups, eq(groups.id, expenses.groupId))
    .where(and(inArray(expenses.id, mine), inArray(expenses.id, theirs), isNull(expenses.deletedAt)))
    .orderBy(asc(expenses.date), asc(expenses.createdAt));
  const live = rows.filter((r) => r.groupDeletedAt === null);
  const list = await expensesWithShares(db, live.map((r) => r.e));
  const groupNames = new Map(live.map((r) => [r.e.id, r.groupName ?? ""]));

  const table: (string | number)[][] = [["Data", "Descrição", "Categoria", "Grupo", "Moeda", "Valor", me.name, friend.name]];
  for (const e of list) {
    const net = new Map(e.shares.map((s) => [s.userId, s.paidMinor - s.owedMinor]));
    table.push([
      e.date,
      e.isPayment ? "Acerto" : e.description,
      e.isPayment ? "Acerto" : categoryOf(e.categoryId).name,
      groupNames.get(e.id) ?? "",
      e.currencyCode,
      decimal(e.costMinor, e.currencyCode),
      decimal(net.get(me.id) ?? 0, e.currencyCode),
      decimal(net.get(friendId) ?? 0, e.currencyCode),
    ]);
  }
  return csvResponse(c, `${me.name} e ${friend.name}`, table);
});

/* ---------- Totais do grupo ---------- */

extraRoutes.get("/groups/:id/totals", requireUser, async (c) => {
  const g = await memberGroup(c);
  const db = c.var.db;
  const rows = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.groupId, g.id), isNull(expenses.deletedAt), eq(expenses.isPayment, false)));
  const list = await expensesWithShares(db, rows);
  const names = new Map((await peopleByIds(db, list.flatMap((e) => e.shares.map((s) => s.userId)))).map((p) => [p.id, p.name]));

  type Acc = {
    total: number;
    day: Map<string, number>;
    cat: Map<string, number>;
    month: Map<string, number>;
    person: Map<string, { paid: number; owed: number }>;
    dayPerson: Map<string, number>;
  };
  const byCurrency = new Map<string, Acc>();
  for (const e of list) {
    const acc = byCurrency.get(e.currencyCode) ?? {
      total: 0,
      day: new Map(),
      cat: new Map(),
      month: new Map(),
      person: new Map(),
      dayPerson: new Map(),
    };
    acc.total += e.costMinor;
    acc.day.set(e.date, (acc.day.get(e.date) ?? 0) + e.costMinor);
    acc.cat.set(e.categoryId, (acc.cat.get(e.categoryId) ?? 0) + e.costMinor);
    const month = e.date.slice(0, 7);
    acc.month.set(month, (acc.month.get(month) ?? 0) + e.costMinor);
    for (const s of e.shares) {
      const p = acc.person.get(s.userId) ?? { paid: 0, owed: 0 };
      p.paid += s.paidMinor;
      p.owed += s.owedMinor;
      acc.person.set(s.userId, p);
      if (s.paidMinor > 0) {
        const dpKey = `${e.date}|${s.userId}`;
        acc.dayPerson.set(dpKey, (acc.dayPerson.get(dpKey) ?? 0) + s.paidMinor);
      }
    }
    byCurrency.set(e.currencyCode, acc);
  }

  const body: GroupTotals = {
    currencies: [...byCurrency]
      .sort((a, b) => b[1].total - a[1].total)
      .map(([currency, acc]) => ({
        currency,
        totalMinor: acc.total,
        byCategory: [...acc.cat].map(([categoryId, amountMinor]) => ({ categoryId, amountMinor })).sort((a, b) => b.amountMinor - a.amountMinor),
        byDay: [...acc.day].map(([date, amountMinor]) => ({ date, amountMinor })),
        byMonth: [...acc.month].map(([month, amountMinor]) => ({ month, amountMinor })).sort((a, b) => (a.month < b.month ? -1 : 1)),
        byPerson: [...acc.person]
          .map(([userId, v]) => ({ userId, name: names.get(userId) ?? "?", paidMinor: v.paid, owedMinor: v.owed }))
          .sort((a, b) => b.owedMinor - a.owedMinor),
        byDayPerson: [...acc.dayPerson]
          .map(([k, amountMinor]) => {
            const [date = "", userId = ""] = k.split("|");
            return { date, userId, amountMinor };
          })
          .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.amountMinor - a.amountMinor)),
      })),
  };
  return c.json(body);
});

/* ---------- Foto do recibo ---------- */

/** O bucket do R2 é opcional: sem ele o resto do app funciona e só a foto do recibo fica indisponível. */
function receipts(c: Ctx): R2Bucket {
  const bucket = (c.env as Partial<Env>).RECEIPTS;
  if (!bucket) fail("invalid", "A foto de recibo não está disponível nesta instalação (falta ativar o armazenamento R2).");
  return bucket;
}

extraRoutes.put("/expenses/:id/receipt", requireUser, async (c) => {
  const { expense, shareRows } = await loadVisible(c, c.req.param("id"));
  if (expense.createdBy !== c.var.user.id && !shareRows.some(s => s.userId === c.var.user.id)) fail("not_found", "Recibo indisponível.");
  await ensureNotRemoved(c, expense, shareRows);
  if (expense.deletedAt !== null) fail("gone", "Esta despesa foi excluída.");
  const type = (c.req.header("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(type)) fail("invalid", "O recibo precisa ser uma foto (JPEG, PNG ou WebP).");
  if (Number(c.req.header("content-length") ?? 0) > MAX_RECEIPT_BYTES) fail("invalid", "A foto é grande demais. O limite é 5 MB.");
  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength === 0) fail("invalid", "A foto chegou vazia.");
  if (bytes.byteLength > MAX_RECEIPT_BYTES) fail("invalid", "A foto é grande demais. O limite é 5 MB.");

  const key = `recibos/${expense.id}/${newId()}`;
  await receipts(c).put(key, bytes, { httpMetadata: { contentType: type } });
  await c.var.db.update(expenses).set({ receiptKey: key, updatedAt: now() }).where(eq(expenses.id, expense.id));
  if (expense.receiptKey) await receipts(c).delete(expense.receiptKey);
  return c.json({ ok: true });
});

extraRoutes.get("/expenses/:id/receipt", requireUser, async (c) => {
  const { expense, shareRows } = await loadVisible(c, c.req.param("id"));
  if (expense.createdBy !== c.var.user.id && !shareRows.some(s => s.userId === c.var.user.id)) fail("not_found", "Recibo indisponível.");
  const object = expense.receiptKey ? await receipts(c).get(expense.receiptKey) : null;
  if (!object) fail("not_found", "Esta despesa não tem recibo.");
  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType ?? "image/jpeg",
      "content-length": String(object.size),
      "x-content-type-options": "nosniff",
    },
  });
});

extraRoutes.delete("/expenses/:id/receipt", requireUser, async (c) => {
  const { expense, shareRows } = await loadVisible(c, c.req.param("id"));
  if (expense.createdBy !== c.var.user.id && !shareRows.some(s => s.userId === c.var.user.id)) fail("not_found", "Recibo indisponível.");
  await ensureNotRemoved(c, expense, shareRows);
  if (expense.receiptKey) {
    await receipts(c).delete(expense.receiptKey);
    await c.var.db.update(expenses).set({ receiptKey: null, updatedAt: now() }).where(eq(expenses.id, expense.id));
  }
  return c.json({ ok: true });
});

/* ---------- Leitura automática de recibo ---------- */

/**
 * Recebe a foto e devolve uma sugestão (estabelecimento, data, total, itens). Nada é
 * gravado: quem decide o que entra na despesa é a pessoa, na tela seguinte.
 */
extraRoutes.post("/receipts/scan", requireUser, async (c) => {
  const type = (c.req.header("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (!/^image\/(jpeg|png|webp)$/.test(type)) fail("invalid", "Envie uma foto do recibo (JPEG, PNG ou WebP).");
  if (Number(c.req.header("content-length") ?? 0) > MAX_RECEIPT_BYTES) fail("invalid", "A foto é grande demais. O limite é 5 MB.");
  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength === 0) fail("invalid", "A foto chegou vazia.");
  if (bytes.byteLength > MAX_RECEIPT_BYTES) fail("invalid", "A foto é grande demais. O limite é 5 MB.");
  const asked = c.req.query("currency") ?? "";
  const currency = currencyOf(asked) ? asked : c.var.user.defaultCurrency;
  await meterFor(c, "scan");
  const suggestion: ReceiptSuggestion = await readReceipt(c.env, bytes, type, currency);
  return c.json({ suggestion });
});

/* ---------- Lembrete dentro do app ---------- */

extraRoutes.post("/friends/:id/remind", requireUser, async (c) => {
  const id = c.req.param("id");
  if (id === c.var.user.id || !(await canInvolve(c.var.db, c.var.user.id, id))) fail("not_found", "Pessoa não encontrada.");
  await reserve(c, "remind:" + c.var.user.id + ":" + id, 1, 24 * 3600000, "Você já enviou um lembrete a esta pessoa hoje.");
  await recordActivity(c.var.db, { actorId: c.var.user.id, kind: "reminder", recipients: [id] }, pushCtx(c));
  return c.json({ ok: true });
});

/* ---------- Diagnóstico ---------- */

/**
 * O app conta o que aconteceu num passo que só dá para ver no celular (agenda de
 * contatos, erro de tela). Vai para o log do Worker; nada é gravado no banco.
 */
extraRoutes.post("/log", requireUser, async (c) => {
  const texto = (await c.req.text()).slice(0, 4000);
  let corpo: { evento?: unknown; dados?: unknown } = {};
  try {
    corpo = JSON.parse(texto) as typeof corpo;
  } catch {
    // corpo ilegível: registra assim mesmo, como texto
    corpo = { evento: "ilegivel", dados: texto.slice(0, 300) };
  }
  console.log("[app]", c.var.user.id.slice(0, 8), String(corpo.evento).slice(0, 40), JSON.stringify(corpo.dados ?? null).slice(0, 3000));
  return c.json({ ok: true });
});
