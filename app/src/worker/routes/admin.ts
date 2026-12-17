import { isNotNull, ne } from "drizzle-orm";
import { Hono } from "hono";
import { resetTestDataSchema } from "../../shared/schemas";
import { requireUser } from "../auth/middleware";
import {
  activity,
  challenges,
  comments,
  expenses,
  friendships,
  groupMembers,
  groups,
  invites,
  passkeys,
  pushSubscriptions,
  sessions,
  shares,
  users,
} from "../db/schema";
import { fail, readBody, type AppEnv } from "../lib/http";

export const adminRoutes = new Hono<AppEnv>();
adminRoutes.use(requireUser);

/**
 * Limpa toda a base de testes (grupos, despesas, acertos, histórico, convites,
 * amigos, demais usuários e objetos do R2), preservando apenas a conta do administrador.
 */
adminRoutes.post("/reset-test-data", async (c) => {
  const me = c.var.user;
  if (!me.isOwner) fail("forbidden", "Apenas o administrador pode limpar a base.");

  await readBody(c, resetTestDataSchema);
  const db = c.var.db;

  const [receiptRows, otherUsers] = await Promise.all([
    db.select({ key: expenses.receiptKey }).from(expenses).where(isNotNull(expenses.receiptKey)),
    db.select({ id: users.id, avatarKey: users.avatarKey }).from(users).where(ne(users.id, me.id)),
  ]);

  const r2Keys: string[] = [];
  for (const r of receiptRows) {
    if (r.key) r2Keys.push(r.key);
  }
  for (const u of otherUsers) {
    if (u.avatarKey?.startsWith("foto-")) {
      r2Keys.push(`avatars/${u.id}/${u.avatarKey}.jpg`);
    }
  }

  await db.batch([
    db.delete(comments),
    db.delete(shares),
    db.delete(expenses),
    db.delete(activity),
    db.delete(invites),
    db.delete(groupMembers),
    db.delete(groups),
    db.delete(friendships),
    db.delete(challenges),
    db.delete(pushSubscriptions).where(ne(pushSubscriptions.userId, me.id)),
    db.delete(sessions).where(ne(sessions.userId, me.id)),
    db.delete(passkeys).where(ne(passkeys.userId, me.id)),
    db.delete(users).where(ne(users.id, me.id)),
  ]);

  const bucket = (c.env as Partial<Env>).RECEIPTS;
  if (bucket && r2Keys.length > 0) {
    for (let i = 0; i < r2Keys.length; i += 500) {
      await bucket.delete(r2Keys.slice(i, i + 500)).catch(() => {
        console.error("Falha ao remover objetos antigos do R2 durante limpeza de testes");
      });
    }
  }

  return c.json({ ok: true });
});
