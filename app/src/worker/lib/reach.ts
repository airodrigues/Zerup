import { eq } from "drizzle-orm";
import { passkeys, type UserRow } from "../db/schema";
import type { Ctx } from "./http";

/**
 * Quem convidou já vê tudo o que esta pessoa tem: está em todos os grupos e despesas dela,
 * e ela não tem outros amigos. Só assim um link feito por ele pode abrir a conta dela.
 */
async function withinReach(c: Ctx, inviter: string, person: string): Promise<boolean> {
  const outside = await c.env.DB.prepare(`SELECT 1 WHERE
    EXISTS (SELECT 1 FROM (
      SELECT group_id FROM group_members WHERE user_id = ?2
      UNION SELECT id FROM groups WHERE created_by = ?2
      UNION SELECT e.group_id FROM shares s JOIN expenses e ON e.id = s.expense_id WHERE s.user_id = ?2 AND e.group_id IS NOT NULL
    ) g WHERE NOT EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g.group_id AND m.user_id = ?1))
    OR EXISTS (SELECT 1 FROM shares s JOIN expenses e ON e.id = s.expense_id
      WHERE s.user_id = ?2 AND e.group_id IS NULL AND e.created_by <> ?1
      AND NOT EXISTS (SELECT 1 FROM shares o WHERE o.expense_id = e.id AND o.user_id = ?1))
    OR EXISTS (SELECT 1 FROM friendships WHERE (user_a = ?2 AND user_b <> ?1) OR (user_b = ?2 AND user_a <> ?1))`)
    .bind(inviter, person).first();
  return !outside;
}

/** O contato ainda não tem conta, e o link de `inviter` basta para ele entrar. */
export const canEnter = async (c: Ctx, inviter: string, u: UserRow) =>
  !u.accountId && !u.erasedAt && u.createdBy === inviter && (await withinReach(c, inviter, u.id));

/** Entrou pelo link, não salvou outro jeito de voltar e ainda não usa o Zerup com mais ninguém. PIN sem e-mail não conta. */
export async function canReopen(c: Ctx, inviter: string, u: UserRow): Promise<boolean> {
  if (!u.accountId || u.erasedAt || u.createdBy !== inviter || u.email || u.googleSub || u.phoneLogin) return false;
  const [key] = await c.var.db.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.userId, u.id)).limit(1);
  return !key && (await withinReach(c, inviter, u.id));
}
