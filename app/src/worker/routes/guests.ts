import { Hono } from "hono";
import { z } from "zod";
import { and, eq, gt, isNull } from "drizzle-orm";
import { requireUser } from "../auth/middleware";
import { guestLinks, users } from "../db/schema";
import { fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { now, randomToken, sha256Hex } from "../lib/ids";
import { isMember } from "../lib/ledger";
import { loadLive, liveStub } from "./live";
import { computeItemized } from "../../shared/itemized";

export const guestRoutes = new Hono<AppEnv>();
const expired = "Convite encerrado ou indisponível.";
async function checkSeat(c: Ctx, id: string, group: string | null) {
  const [person] = await c.var.db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, id), isNull(users.accountId), isNull(users.erasedAt)));
  if (!person || (group && !(await isMember(c.var.db, group, id))))
    fail("forbidden", "Escolha alguém sem conta que participe da divisão.");
}
guestRoutes.post("/link", requireUser, async (c) => {
  const { id, seat, revoke } = await readBody(
    c,
    z.object({ id: z.string().max(64), seat: z.string().max(64), revoke: z.boolean() }),
  );
  const state = await loadLive(c, id);
  if (state.creatorId !== c.var.user.id || !state.participants.some((p) => p.id === seat))
    fail("forbidden", "Somente o responsável pode convidar.");
  const db = c.var.db;
  if (revoke) {
    await db.delete(guestLinks).where(and(eq(guestLinks.liveId, id), eq(guestLinks.userId, seat)));
    return c.json({ ok: true });
  }
  if (state.closedExpenseId || state.frozen) fail("gone", expired);
  await checkSeat(c, seat, state.groupId);
  const token = randomToken();
  const digest = await sha256Hex(token);
  const expiresAt = Math.min(state.createdAt + 86400000, now() + 4 * 3600000);
  await db
    .insert(guestLinks)
    .values({ digest, liveId: id, userId: seat, expiresAt })
    .onConflictDoUpdate({ target: [guestLinks.liveId, guestLinks.userId], set: { digest, expiresAt } });
  return c.json({ token });
});

// O link contém um segredo no fragmento. Nunca vai na URL de uma requisição HTTP.
guestRoutes.post("/bill", async (c) => {
  const { token, claim } = await readBody(
    c,
    z
      .object({
        token: z.string().length(43),
        claim: z
          .object({ itemId: z.string().max(64), on: z.boolean() })
          .strict()
          .optional(),
      })
      .strict(),
  );
  const [link] = await c.var.db
    .select()
    .from(guestLinks)
    .where(and(eq(guestLinks.digest, await sha256Hex(token)), gt(guestLinks.expiresAt, now())));
  if (!link) fail("gone", expired);
  const stub = liveStub(c.env, link.liveId);
  const initial = await stub.getState();
  const person = initial?.participants.find((p) => p.id === link.userId);
  if (!initial || !person || initial.closedExpenseId || initial.frozen) fail("gone", expired);
  await checkSeat(c, person.id, initial.groupId);
  if (claim && !initial.items.some((i) => i.id === claim.itemId)) fail("invalid", "Item inválido.");
  const state = claim ? await stub.claim(claim.itemId, person.id, claim.on) : initial;
  if (!state || state.closedExpenseId || state.frozen) fail("gone", expired);
  const split = computeItemized(state.items, state.adjustments);
  return c.json({
    title: state.title,
    name: person.name,
    currency: state.currencyCode,
    adjustments: state.adjustments.map((a) => ({ name: a.name, amount: a.amountMinor })),
    total: split.ok ? (split.owed[person.id] ?? 0) : null,
    items: state.items.map((i) => ({
      id: i.id,
      name: i.name,
      amount: i.amountMinor,
      mine: i.claimedBy.includes(person.id),
      count: i.claimedBy.length,
    })),
  });
});
