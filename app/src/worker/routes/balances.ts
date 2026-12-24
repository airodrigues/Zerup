import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { removeFriendSchema, type BalancesOverview, type FriendDetail } from "../../shared/schemas";
import { requireUser } from "../auth/middleware";
import { expenses, friendships, groupMembers, groups, invites, shares, users } from "../db/schema";
import { fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { now } from "../lib/ids";
import { pairBalances, peopleByIds, toMoney } from "../lib/ledger";
import { friendOf, friendVisibility, orderedPair, toPerson } from "../lib/people";
import { canReopen } from "../lib/reach";

export const balanceRoutes = new Hono<AppEnv>();

function friendshipOf(me: string, other: string) {
  const pair = orderedPair(me, other);
  return and(eq(friendships.userA, pair.userA), eq(friendships.userB, pair.userB));
}

// Só permite retirar, junto com o contato, um convidado que eu mesmo
// adicionei e que ainda não apareceu nas despesas ou na divisão padrão.
function removableGroups(c: Ctx, other: string) {
  const me = c.var.user.id;
  const db = c.var.db;
  const mine = db.select({ id: groupMembers.groupId }).from(groupMembers).where(eq(groupMembers.userId, me));
  return db.select({ id: groups.id, name: groups.name }).from(groups)
    .innerJoin(groupMembers, eq(groupMembers.groupId, groups.id))
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(and(
      eq(users.id, other), eq(users.createdBy, me), ne(users.registrationStatus, "confirmed"),
      eq(groups.createdBy, me), eq(groupMembers.addedBy, me), inArray(groups.id, mine), isNull(groups.deletedAt),
      sql`instr(coalesce(${groups.defaultSplit}, ''), ${other}) = 0`,
      sql`not exists (select 1 from shares s join expenses e on e.id = s.expense_id
        where s.user_id = ${other} and e.group_id = ${groups.id})`,
    ));
}

balanceRoutes.delete("/friends/:id", requireUser, async (c) => {
  const db = c.var.db;
  const me = c.var.user.id;
  const id = c.req.param("id");
  const where = friendshipOf(me, id);
  const [friend] = await db.select({ id: friendships.id }).from(friendships).where(where).limit(1);
  if (!friend || id === me) fail("not_found", "Amigo não encontrado.");
  const { groupIds } = c.req.header("content-type") ? await readBody(c, removeFriendSchema) : { groupIds: [] };
  // Duas pendências em sentidos opostos podem ter saldo total zero.
  if ((await pairBalances(db, me)).some((p) => p.otherId === id && p.amountMinor !== 0)) {
    fail("conflict", "Há acertos pendentes entre vocês. Confira os saldos antes de remover.");
  }
  const t = now();
  const sharedWith = (who: string) => db.select({ id: shares.expenseId }).from(shares).where(eq(shares.userId, who));
  if (groupIds.length) {
    const allowed = new Set((await removableGroups(c, id)).map((g) => g.id));
    if (groupIds.some((gid) => !allowed.has(gid))) {
      fail("conflict", "A participação nos grupos mudou. Atualize a página e confira os participantes.");
    }
  }
  await db.batch([
    db.update(friendships).set(friendVisibility(me, id, true)).where(where),
    // Uma repetição antiga não pode continuar lançando despesas entre os dois.
    db.update(expenses).set({ repeatInterval: "never", nextRepeatDate: null }).where(and(isNull(expenses.groupId),
      ne(expenses.repeatInterval, "never"), inArray(expenses.id, sharedWith(me)), inArray(expenses.id, sharedWith(id)))),
    db.update(invites).set({ usedAt: t }).where(and(eq(invites.userId, id), eq(invites.createdBy, me), isNull(invites.usedAt))),
    db.update(users).set({ registrationStatus: "dummy", updatedAt: t })
      .where(and(eq(users.id, id), eq(users.createdBy, me), eq(users.registrationStatus, "invited"),
        sql`not exists (select 1 from invites where user_id = ${id} and used_at is null)`)),
    ...(groupIds.length ? [
      db.delete(groupMembers).where(and(eq(groupMembers.userId, id), inArray(groupMembers.groupId, groupIds),
        sql`${groupMembers.groupId} in (select id from (${removableGroups(c, id)}))`)),
      db.update(groups).set({ updatedAt: t }).where(inArray(groups.id, groupIds)),
    ] : []),
  ]);
  return c.json({ ok: true });
});

balanceRoutes.post("/friends/:id/restore", requireUser, async (c) => {
  const me = c.var.user.id;
  const id = c.req.param("id");
  const updated = await c.var.db.update(friendships).set(friendVisibility(me, id, false))
    .where(friendshipOf(me, id)).returning({ id: friendships.id });
  if (!updated.length) fail("not_found", "Amigo não encontrado.");
  return c.json({ ok: true });
});

function add(map: Map<string, number>, currency: string, amount: number) {
  map.set(currency, (map.get(currency) ?? 0) + amount);
}

/** Resumo geral: o saldo com cada amigo e o total por moeda. */
balanceRoutes.get("/balances", requireUser, async (c) => {
  const db = c.var.db;
  const me = c.var.user.id;
  const pairs = await pairBalances(db, me);

  const byOther = new Map<string, Map<string, number>>();
  const totals = new Map<string, number>();
  for (const p of pairs) {
    const m = byOther.get(p.otherId) ?? new Map<string, number>();
    add(m, p.currency, p.amountMinor);
    byOther.set(p.otherId, m);
    add(totals, p.currency, p.amountMinor);
  }

  const friendRows = await db
    .select({ user: users })
    .from(friendships)
    .innerJoin(
      users,
      or(
        and(eq(friendships.userA, me), eq(users.id, friendships.userB)),
        and(eq(friendships.userB, me), eq(users.id, friendships.userA)),
      ),
    )
    .where(friendOf(me));
  const people = new Map(friendRows.map((r) => [r.user.id, toPerson(r.user)]));
  // alguém com saldo que não está na lista de amigos também precisa aparecer
  const missing = [...byOther.keys()].filter((id) => !people.has(id));
  for (const p of await peopleByIds(db, missing)) people.set(p.id, p);

  const body: BalancesOverview = {
    friends: [...people.values()]
      .map((person) => ({ person, balances: toMoney(byOther.get(person.id) ?? new Map()) }))
      .sort((a, b) => a.person.name.localeCompare(b.person.name, "pt-BR")),
    totals: toMoney(totals),
  };
  return c.json(body);
});

/** Um amigo: saldo total e o saldo aberto por contexto (fora de grupo e cada grupo). */
balanceRoutes.get("/friends/:id", requireUser, async (c) => {
  const db = c.var.db;
  const me = c.var.user.id;
  const id = c.req.param("id");
  const pairs = (await pairBalances(db, me)).filter((p) => p.otherId === id);
  const person = (await db.select().from(users).where(eq(users.id, id)).limit(1))[0];
  const [friend] = await db.select().from(friendships).where(friendshipOf(me, id)).limit(1);
  if (!person || id === me || (pairs.length === 0 && !friend)) {
    fail("not_found", "Pessoa não encontrada.");
  }

  const total = new Map<string, number>();
  const byContext = new Map<string, Map<string, number>>();
  for (const p of pairs) {
    add(total, p.currency, p.amountMinor);
    const key = p.groupId ?? "";
    const m = byContext.get(key) ?? new Map<string, number>();
    add(m, p.currency, p.amountMinor);
    byContext.set(key, m);
  }
  const groupIds = [...byContext.keys()].filter((k) => k !== "");
  const names = new Map<string, string>();
  if (groupIds.length > 0) {
    for (const g of await db.select({ id: groups.id, name: groups.name }).from(groups).where(inArray(groups.id, groupIds))) {
      names.set(g.id, g.name);
    }
  }

  const body: FriendDetail = {
    person: toPerson(person),
    friend: !!friend,
    reopen: !!friend && (await canReopen(c, me, person)),
    removed: friend ? (me === friend.userA ? friend.hiddenA : friend.hiddenB) : false,
    removableGroups: person.createdBy === me && person.registrationStatus !== "confirmed" ? await removableGroups(c, id) : [],
    balances: toMoney(total),
    contexts: [...byContext]
      .map(([key, m]) => ({
        groupId: key === "" ? null : key,
        groupName: key === "" ? null : (names.get(key) ?? null),
        balances: toMoney(m),
      }))
      .filter((ctx) => ctx.balances.length > 0),
  };
  return c.json(body);
});
