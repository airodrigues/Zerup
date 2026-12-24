import { and, asc, desc, eq, exists, inArray, isNull, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  commentSchema,
  type ActivityData,
  type ActivityFeed,
  type CommentDto,
  type GroupInviteInfo,
} from "../../shared/schemas";
import { requireUser } from "../auth/middleware";
import { activity, comments, expenses, accessRequests, departures, groupMembers, groups, shares, users } from "../db/schema";
import type { Db } from "../db/client";
import { recordActivity } from "../lib/activity";
import { pushCtx } from "../lib/push";
import { fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { newId, now } from "../lib/ids";
import { memberIds } from "../lib/ledger";
import { announce, ensureNotRemoved, loadVisible } from "./expenses";

export const collabRoutes = new Hono<AppEnv>();

/* ---------- Entrar num grupo pelo link ---------- */

async function groupByCode(c: Ctx) {
  const code = c.req.param("code") ?? "";
  const g = code ? (await c.var.db.select().from(groups).where(eq(groups.inviteCode, code)).limit(1))[0] : undefined;
  if (!g || g.deletedAt !== null || !g.inviteExpiresAt || g.inviteExpiresAt <= now()) fail("not_found", "Este link de grupo não vale mais. Peça um novo a quem te chamou.");
  return g;
}

collabRoutes.get("/group-invites/:code", requireUser, async (c) => {
  const g = await groupByCode(c);
  const ids = await memberIds(c.var.db, g.id);
  const info: GroupInviteInfo = {
    groupId: g.id,
    groupName: g.name,
    memberCount: ids.length,
    autoJoin: g.autoJoin,
    alreadyMember: ids.includes(c.var.user.id),
  };
  return c.json(info);
});

collabRoutes.post("/group-invites/:code/join", requireUser, async (c) => {
  const g = await groupByCode(c);
  const db = c.var.db;
  const me = c.var.user;
  const current = await memberIds(db, g.id);
  if (!current.includes(me.id)) {
    const t = now();
    if (!g.autoJoin) {
      const added = await db.insert(accessRequests).values({ id: newId(), groupId: g.id, requester: me.id, code: g.inviteCode, expiresAt: g.inviteExpiresAt! }).onConflictDoNothing().returning();
      if (added.length) {
        await recordActivity(db, { actorId: me.id, kind: "join_requested", recipients: [g.createdBy], groupId: g.id, data: { groupName: g.name }, own: false }, pushCtx(c));
      }
      return c.json({ groupId: g.id, pending: true }, 202);
    }
    await db.batch([
      db.delete(departures).where(and(eq(departures.groupId,g.id),eq(departures.userId,me.id))),
      db.insert(groupMembers).values({ groupId: g.id, userId: me.id, addedBy: me.id, createdAt: t }),
      db.update(groups).set({ updatedAt: t }).where(eq(groups.id, g.id)),
    ]);
    await recordActivity(db, {
      actorId: me.id,
      kind: "group_joined",
      recipients: current,
      groupId: g.id,
      data: { groupName: g.name, personName: me.name },
    }, pushCtx(c));
  }
  return c.json({ groupId: g.id });
});

/* ---------- Atividade ---------- */

/** Novidades da pessoa, menos as de grupos de que ela saiu e as de acertos entre outros. */
export function visibleActivity(db: Db, me: string) {
  const memberships = db.select({ id: groupMembers.groupId }).from(groupMembers).where(eq(groupMembers.userId, me));
  const mine = db.select({ id: shares.expenseId }).from(shares).where(eq(shares.userId, me));
  return and(eq(activity.userId, me),
    or(isNull(activity.groupId), inArray(activity.groupId, memberships)),
    // Correlacionada de propósito: cada novidade busca só a própria despesa. Com IN, o banco
    // montaria antes a lista de despesas de todo mundo, a cada consulta de cada app aberto.
    or(isNull(activity.expenseId), exists(db.select({ id: expenses.id }).from(expenses)
      .where(and(eq(expenses.id, activity.expenseId), or(eq(expenses.isPayment, false), inArray(expenses.id, mine)))))));
}

collabRoutes.get("/activity", requireUser, async (c) => {
  const db = c.var.db;
  const me = c.var.user.id;
  const visible = visibleActivity(db, me);
  const rows = await db
    .select({ a: activity, actorName: users.name })
    .from(activity)
    .innerJoin(users, eq(users.id, activity.actorId))
    .where(visible)
    .orderBy(desc(activity.createdAt))
    .limit(100);
  const unread = await db
    .select({ n: sql<number>`count(*)` })
    .from(activity)
    .where(and(visible, isNull(activity.readAt)));
  const feed: ActivityFeed = {
    items: rows.map(({ a, actorName }) => {
      let data: ActivityData = {};
      try {
        data = JSON.parse(a.data) as ActivityData;
      } catch {
        data = {};
      }
      return {
        id: a.id,
        kind: a.kind,
        actor: { id: a.actorId, name: actorName },
        expenseId: a.expenseId,
        groupId: a.groupId,
        data,
        createdAt: a.createdAt,
        read: a.readAt !== null,
      };
    }),
    unread: unread[0]?.n ?? 0,
  };
  return c.json(feed);
});

collabRoutes.post("/activity/read", requireUser, async (c) => {
  const raw = (await c.req.text()).trim();
  let filter: { id?: string; expenseId?: string; groupId?: string } = {};
  if (raw) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      fail("invalid", "Corpo da requisição inválido.");
    }
    const parsed = z
      .object({
        id: z.string().min(1).max(64).optional(),
        expenseId: z.string().min(1).max(64).optional(),
        groupId: z.string().min(1).max(64).optional(),
      })
      .strict()
      .safeParse(parsedJson);
    if (!parsed.success) fail("invalid", "Dados inválidos.");
    filter = parsed.data;
  }

  const me = c.var.user.id;
  const condition = filter.id
    ? and(eq(activity.userId, me), eq(activity.id, filter.id), isNull(activity.readAt))
    : filter.expenseId
      ? and(eq(activity.userId, me), eq(activity.expenseId, filter.expenseId), isNull(activity.readAt))
      : filter.groupId
        ? and(eq(activity.userId, me), eq(activity.groupId, filter.groupId), isNull(activity.expenseId), isNull(activity.readAt))
        : and(eq(activity.userId, me), isNull(activity.readAt));

  await c.var.db.update(activity).set({ readAt: now() }).where(condition);
  return c.json({ ok: true });
});

/* ---------- Comentários ---------- */

collabRoutes.get("/expenses/:id/comments", requireUser, async (c) => {
  const { expense } = await loadVisible(c, c.req.param("id"));
  const rows = await c.var.db
    .select({ c: comments, userName: users.name })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.userId))
    .where(and(eq(comments.expenseId, expense.id), isNull(comments.deletedAt)))
    .orderBy(asc(comments.createdAt));
  const list: CommentDto[] = rows.map((r) => ({
    id: r.c.id,
    userId: r.c.userId,
    userName: r.userName,
    body: r.c.body,
    createdAt: r.c.createdAt,
  }));
  return c.json({ comments: list });
});

collabRoutes.post("/expenses/:id/comments", requireUser, async (c) => {
  const { expense, shareRows } = await loadVisible(c, c.req.param("id"));
  await ensureNotRemoved(c, expense, shareRows);
  const body = await readBody(c, commentSchema);
  const id = newId();
  await c.var.db.insert(comments).values({ id, expenseId: expense.id, userId: c.var.user.id, body: body.body, createdAt: now() });
  await announce(c, expense.id, "comment_added", { text: body.body.slice(0, 140) });
  return c.json({ id });
});

collabRoutes.delete("/comments/:id", requireUser, async (c) => {
  const id = c.req.param("id");
  const row = (await c.var.db.select().from(comments).where(eq(comments.id, id)).limit(1))[0];
  if (!row || row.deletedAt !== null) fail("not_found", "Comentário não encontrado.");
  if (row.userId !== c.var.user.id) fail("forbidden", "Só quem escreveu pode apagar o comentário.");
  await c.var.db.update(comments).set({ deletedAt: now() }).where(eq(comments.id, id));
  return c.json({ ok: true });
});
