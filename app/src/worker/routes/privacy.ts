import { Hono } from "hono";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { deleteCookie } from "hono/cookie";
import { z } from "zod";
import {
  friendships,
  users,
  groups,
  groupMembers,
  expenses,
  shares,
  reports,
  comments,
  invites,
  activity,
  passkeys,
  sessions,
  emailCodes,
  accessRequests,
  guestLinks,
  pushSubscriptions,
} from "../db/schema";
import { requireUser } from "../auth/middleware";
import { SESSION_COOKIE } from "../auth/session";
import { verifyPassword } from "../auth/password";
import { clearAttempts, reserveAttempt } from "../auth/attempts";
import { fail, readBody, type AppEnv } from "../lib/http";
import { now } from "../lib/ids";
import { erasurePlan } from "../lib/erasure";
import { toMe } from "../lib/people";
import { discard } from "./avatars";

export const privacy = new Hono<AppEnv>();
privacy.use(requireUser);
privacy.get("/export", async (c) => {
  const u = c.var.user,
    id = u.id,
    db = c.var.db;
  const [memberships, entries, messages, payments] = await db.batch([
    db
      .select({ id: groups.id, name: groups.name, joinedAt: groupMembers.createdAt })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .where(eq(groupMembers.userId, id)),
    db
      .select({
        expenseId: shares.expenseId,
        description: expenses.description,
        date: expenses.date,
        groupId: expenses.groupId,
        currency: expenses.currencyCode,
        paidMinor: shares.paidMinor,
        owedMinor: shares.owedMinor,
        deletedAt: expenses.deletedAt,
      })
      .from(shares)
      .innerJoin(expenses, eq(expenses.id, shares.expenseId))
      .where(eq(shares.userId, id)),
    db
      .select({ expenseId: comments.expenseId, body: comments.body, createdAt: comments.createdAt })
      .from(comments)
      .where(and(eq(comments.userId, id), isNull(comments.deletedAt))),
    db
      .select({
        id: reports.id,
        currency: reports.currency,
        amountMinor: reports.amount,
        date: reports.date,
        status: reports.status,
        payer: reports.payer,
      })
      .from(reports)
      .where(or(eq(reports.payer, id), eq(reports.creditor, id))),
  ]);
  c.header("Content-Disposition", 'attachment; filename="zerup.json"');
  return c.json({
    exportedAt: new Date().toISOString(),
    profile: { ...toMe(u), createdAt: u.createdAt, pix: u.pix ? JSON.parse(u.pix) : null },
    memberships,
    entries,
    messages,
    payments: payments.map(({ payer, ...p }) => ({ ...p, direction: payer === id ? "out" : "in" })),
  });
});

privacy.get("/erase", async (c) => {
  const { removeIds: _, ...plan } = await erasurePlan(c.var.db, c.var.user.id);
  return c.json(plan);
});

privacy.post("/erase", async (c) => {
  const u = c.var.user,
    id = u.id,
    db = c.var.db;
  const { password } = await readBody(
    c,
    z.object({ password: z.string().min(1).max(200), confirm: z.literal("ZERUP") }),
  );
  if (!u.passwordHash || !u.passwordSalt || !u.passwordIters) fail("forbidden", "Crie um PIN antes de excluir.");
  await reserveAttempt(c, id);
  if (!(await verifyPassword(password, { hash: u.passwordHash, salt: u.passwordSalt, iters: u.passwordIters })))
    fail("forbidden", "O PIN atual não confere.");
  await clearAttempts(c, id);
  const plan = await erasurePlan(db, id);
  if (plan.transfer.length) fail("conflict", "Antes de excluir a conta, transfira a gestão dos grupos que têm outras pessoas com conta.");
  if (plan.reports || plan.balances)
    fail("conflict", "Resolva os saldos e pagamentos pendentes antes de excluir.");
  const t = now();
  // Contato que segue visível em um grupo de outras pessoas mantém o nome; o celular sai sempre.
  const inUse = sql`EXISTS (SELECT 1 FROM group_members m JOIN groups g ON g.id = m.group_id WHERE m.user_id = users.id AND g.deleted_at IS NULL)
    OR EXISTS (SELECT 1 FROM shares s JOIN expenses e ON e.id = s.expense_id JOIN groups g ON g.id = e.group_id
      WHERE s.user_id = users.id AND g.deleted_at IS NULL)`;
  // A linha financeira permanece sem credenciais e não pode ser assumida por convite.
  await db.batch([
    db
      .update(users)
      .set({
        name: "Conta excluída",
        phone: null,
        phoneLogin: false,
        email: null,
        googleSub: null,
        avatarKey: null,
        pix: null,
        accountId: null,
        passwordHash: null,
        passwordIters: null,
        passwordSalt: null,
        createdBy: null,
        erasedAt: t,
        updatedAt: t,
        version: sql`version+1`,
      })
      .where(eq(users.id, id)),
    db.delete(passkeys).where(eq(passkeys.userId, id)),
    db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, id)),
    db.delete(sessions).where(eq(sessions.userId, id)),
    db.delete(guestLinks).where(eq(guestLinks.userId, id)),
    db.delete(emailCodes).where(eq(emailCodes.userId, id)),
    db.delete(accessRequests).where(or(eq(accessRequests.requester, id), eq(accessRequests.participant, id))),
    db
      .update(invites)
      .set({ usedAt: t })
      .where(or(eq(invites.createdBy, id), eq(invites.userId, id))),
    db.delete(activity).where(eq(activity.userId, id)),
    db.update(comments).set({ body: "", deletedAt: t }).where(eq(comments.userId, id)),
    db.update(expenses).set({ repeatInterval: "never", nextRepeatDate: null }).where(eq(expenses.createdBy, id)),
    db
      .update(groups)
      .set({ defaultSplit: null })
      .where(sql`instr(coalesce(default_split,''),${id})>0`),
    db.delete(groupMembers).where(eq(groupMembers.userId, id)),
    db.delete(friendships).where(or(eq(friendships.userA, id), eq(friendships.userB, id))),
    ...plan.removeIds.map((groupId) =>
      db.update(groups).set({ deletedAt: t, deletedBy: id, inviteCode: null, updatedAt: t }).where(eq(groups.id, groupId)),
    ),
    db.update(users).set({ phone: null }).where(and(eq(users.createdBy, id), eq(users.phoneLogin, false))),
    db
      .update(users)
      .set({ name: sql`CASE WHEN ${inUse} THEN name ELSE 'Contato' END`, registrationStatus: "dummy" })
      .where(and(eq(users.createdBy, id), isNull(users.accountId), isNull(users.erasedAt))),
  ]);
  await discard(c, u.avatarKey);
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ ok: true });
});
