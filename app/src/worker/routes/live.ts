import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { DEFAULT_CATEGORY } from "../../shared/categories";
import { computeItemized } from "../../shared/itemized";
import {
  claimSchema,
  createLiveSchema,
  liveItemSchema,
  livePersonSchema,
  type ItemizedSplit,
  type LiveState,
} from "../../shared/live";
import { requireUser } from "../auth/middleware";
import { expenses, friendships, groupMembers, groups, shares } from "../db/schema";
import { canAdminGroups, fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { linkToken, newId, now } from "../lib/ids";
import { isMember, memberIds, peopleByIds } from "../lib/ledger";
import { areFriends, orderedPair } from "../lib/people";
import { announce, checkContext } from "./expenses";
import { addPersonFor } from "./people";

export const liveRoutes = new Hono<AppEnv>();
liveRoutes.use(requireUser);

export const liveStub = (env: Env, id: string) => env.LIVE.get(env.LIVE.idFromName(id));

/** Carrega a sessão exigindo que quem pede seja participante. */
export async function loadLive(c: Ctx, id: string): Promise<LiveState> {
  const state = await liveStub(c.env, id).getState();
  if (!state || (!state.participants.some((p) => p.id === c.var.user.id) && !(state.groupId && canAdminGroups(c) && state.creatorId === c.var.user.id))) {
    fail("not_found", "Divisão ao vivo não encontrada. Ela pode ter expirado.");
  }
  return state;
}

function ensureOpen(state: LiveState): void {
  if (state.closedExpenseId) fail("gone", "Esta divisão já foi fechada.");
  if (state.frozen) fail("conflict", "A conta está sendo fechada agora.");
}

function ensureCreator(c: Ctx, state: LiveState): void {
  if (state.creatorId !== c.var.user.id) fail("forbidden", "Só quem criou a divisão pode fazer isso.");
}

const sent = (state: LiveState | null) => {
  if (!state) fail("not_found", "Divisão ao vivo não encontrada.");
  return state;
};

liveRoutes.post("/", async (c) => {
  const body = await readBody(c, createLiveSchema);
  const db = c.var.db;
  const me = c.var.user;
  const groupId = body.groupId ?? null;

  let participantIds: string[];
  if (groupId) {
    const g = (await db.select().from(groups).where(eq(groups.id, groupId)).limit(1))[0];
    if (!g || g.deletedAt !== null || (!canAdminGroups(c) && !(await isMember(db, groupId, me.id)))) fail("not_found", "Grupo não encontrado.");
    participantIds = await memberIds(db, groupId);
  } else {
    const friends = [...new Set(body.friendIds)].filter((id) => id !== me.id);
    if (friends.length === 0) fail("invalid", "Escolha pelo menos uma pessoa para dividir.");
    for (const id of friends) {
      if (!(await areFriends(db, me.id, id))) fail("invalid", "Há alguém que não está na sua lista de amigos.");
    }
    participantIds = [me.id, ...friends];
  }
  if (!participantIds.includes(body.payerId)) fail("invalid", "Quem pagou precisa estar na divisão.");

  const people = await peopleByIds(db, participantIds);
  const id = linkToken(10);
  const state: LiveState = {
    id,
    title: body.title,
    currencyCode: body.currencyCode,
    groupId,
    creatorId: me.id,
    payerId: body.payerId,
    date: body.date,
    items: body.items.map((i) => ({ id: newId(), name: i.name, amountMinor: i.amountMinor, claimedBy: [] })),
    adjustments: body.adjustments.map((a) => ({ id: newId(), name: a.name, amountMinor: a.amountMinor })),
    participants: people.map((p) => ({ id: p.id, name: p.name })),
    closedExpenseId: null,
    createdAt: now(),
  };
  await liveStub(c.env, id).init(state);
  return c.json({ state });
});

liveRoutes.get("/:id", async (c) => c.json({ state: await loadLive(c, c.req.param("id")) }));

liveRoutes.post("/:id/claim", async (c) => {
  const id = c.req.param("id");
  const state = await loadLive(c, id);
  ensureOpen(state);
  const body = await readBody(c, claimSchema);
  const userId = body.userId ?? c.var.user.id;
  if (userId !== c.var.user.id) ensureCreator(c, state);
  if (!state.participants.some((p) => p.id === userId)) fail("invalid", "Esta pessoa não está na divisão.");
  if (!state.items.some((i) => i.id === body.itemId)) fail("not_found", "Item não encontrado.");
  return c.json({ state: sent(await liveStub(c.env, id).claim(body.itemId, userId, body.on)) });
});

liveRoutes.post("/:id/items", async (c) => {
  const id = c.req.param("id");
  const state = await loadLive(c, id);
  ensureOpen(state);
  ensureCreator(c, state);
  const body = await readBody(c, liveItemSchema);
  if (state.items.length >= 200) fail("invalid", "A conta já tem itens demais.");
  const item = { id: newId(), name: body.name, amountMinor: body.amountMinor, claimedBy: [] };
  return c.json({ state: sent(await liveStub(c.env, id).addItem(item)) });
});

liveRoutes.delete("/:id/items/:itemId", async (c) => {
  const id = c.req.param("id");
  const state = await loadLive(c, id);
  ensureOpen(state);
  ensureCreator(c, state);
  return c.json({ state: sent(await liveStub(c.env, id).removeItem(c.req.param("itemId"))) });
});

/** Quem criou acrescenta alguém à mesa: pessoa da lista ou alguém novo, que entra como placeholder. */
liveRoutes.post("/:id/people", async (c) => {
  const id = c.req.param("id");
  const state = await loadLive(c, id);
  ensureOpen(state);
  ensureCreator(c, state);
  const body = await readBody(c, livePersonSchema);
  const db = c.var.db;
  if (state.groupId) {
    // a sessão dura até 24 horas: o grupo pode ter sido excluído, ou quem criou pode ter saído
    const g = (await db.select().from(groups).where(eq(groups.id, state.groupId)).limit(1))[0];
    if (!g || g.deletedAt !== null || (!canAdminGroups(c) && !(await isMember(db, state.groupId, c.var.user.id)))) {
      fail("forbidden", "Você não está mais neste grupo.");
    }
  }
  const { person } = await addPersonFor(c, body);
  if (state.groupId && !(await isMember(db, state.groupId, person.id))) {
    const t = now();
    const current = await memberIds(db, state.groupId);
    await db.batch([
      db.insert(groupMembers).values({ groupId: state.groupId, userId: person.id, addedBy: c.var.user.id, createdAt: t }),
      ...current.map((o) =>
        db
          .insert(friendships)
          .values({ id: newId(), ...orderedPair(person.id, o), createdAt: t })
          .onConflictDoNothing(),
      ),
    ]);
  }
  return c.json({ state: sent(await liveStub(c.env, id).addParticipant({ id: person.id, name: person.name })) });
});

/** Fecha a conta: confere que tudo tem dono, calcula e grava a despesa. Repetir devolve a mesma despesa. */
liveRoutes.post("/:id/close", async (c) => {
  const id = c.req.param("id");
  const seen = await loadLive(c, id);
  ensureCreator(c, seen);
  if (seen.closedExpenseId) return c.json({ expenseId: seen.closedExpenseId });

  // congela antes de calcular: marcação que chegar agora é recusada, em vez de ficar de fora da despesa
  const stub = liveStub(c.env, id);
  const state = sent(await stub.freeze());
  if (state.closedExpenseId) return c.json({ expenseId: state.closedExpenseId });

  const result = computeItemized(state.items, state.adjustments);
  if (!result.ok) {
    await stub.unfreeze();
    if (result.error === "unclaimed") {
      const names = state.items.filter((i) => result.itemIds?.includes(i.id)).map((i) => i.name);
      fail("invalid", `Ainda falta alguém marcar: ${names.join(", ")}.`, { itemIds: result.itemIds });
    }
    fail("invalid", result.error === "empty" ? "A conta não tem itens." : "O desconto é maior que a conta.");
  }

  const db = c.var.db;
  const guid = `ao-vivo-${id}`;
  const findExisting = async () =>
    (await db.select({ id: expenses.id, creationMethod: expenses.creationMethod }).from(expenses).where(eq(expenses.guid, guid)).limit(1))[0];
  const existing = await findExisting();
  let expenseId = existing?.creationMethod === "live_split" ? existing.id : undefined;
  if (!expenseId) {
    const participants = [...new Set([state.payerId, ...Object.keys(result.owed)])];
    try {
      await checkContext(c, state.groupId, participants);
    } catch (err) {
      await stub.unfreeze();
      throw err;
    }
    const split: ItemizedSplit = { type: "itemized", items: state.items, adjustments: state.adjustments };
    const t = now();
    expenseId = newId();
    try {
      await db.batch([
      db.insert(expenses).values({
        id: expenseId,
        guid,
        groupId: state.groupId,
        description: state.title,
        costMinor: result.total,
        currencyCode: state.currencyCode,
        date: state.date,
        categoryId: DEFAULT_CATEGORY,
        splitType: "itemized",
        splitInput: JSON.stringify(split),
        creationMethod: "live_split",
        createdBy: c.var.user.id,
        createdAt: t,
        updatedAt: t,
      }),
      ...participants.map((userId) =>
        db.insert(shares).values({
          expenseId: expenseId!,
          userId,
          paidMinor: userId === state.payerId ? result.total : 0,
          owedMinor: result.owed[userId] ?? 0,
        }),
      ),
      ]);
      await announce(c, expenseId, "expense_created");
    } catch (err) {
      // dois fechamentos ao mesmo tempo: o outro já gravou a despesa desta sessão
      const other = String(err).includes("UNIQUE") ? await findExisting() : undefined;
      if (other?.creationMethod !== "live_split") {
        await stub.unfreeze();
        throw err;
      }
      expenseId = other.id;
    }
  }
  await stub.close(expenseId);
  return c.json({ expenseId });
});
