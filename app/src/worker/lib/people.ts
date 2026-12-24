import { and, eq, or } from "drizzle-orm";
import type { Me, Person } from "../../shared/schemas";
import type { Db } from "../db/client";
import { friendships, type UserRow } from "../db/schema";
import { newId, now } from "./ids";

/** O que os outros podem ver de uma pessoa. Nunca inclui nada de senha. */
export function toPerson(u: UserRow): Person {
  return { id: u.id, name: u.name, phone: null, registrationStatus: u.registrationStatus };
}

export function toMe(u: UserRow): Me {
  return { ...toPerson(u), ...(u.email ? { email: u.email } : {}), phone: u.phoneLogin ? u.phone : null, hasPassword: !!u.passwordHash, defaultCurrency: u.defaultCurrency };
}

/** A amizade é guardada uma vez só, com o par em ordem. */
export function orderedPair(a: string, b: string): { userA: string; userB: string } {
  return a < b ? { userA: a, userB: b } : { userA: b, userB: a };
}

export async function areFriends(db: Db, a: string, b: string): Promise<boolean> {
  const pair = orderedPair(a, b);
  const rows = await db
    .select({ id: friendships.id })
    .from(friendships)
    .where(and(eq(friendships.userA, pair.userA), eq(friendships.userB, pair.userB)))
    .limit(1);
  return rows.length > 0;
}

/** Quem tirou `me` da própria lista. O histórico fica, mas `me` não pode mais envolver essa pessoa. */
export async function removedBy(db: Db, me: string): Promise<Set<string>> {
  const rows = await db.select({ a: friendships.userA, b: friendships.userB }).from(friendships).where(or(
    and(eq(friendships.userA, me), eq(friendships.hiddenB, true)),
    and(eq(friendships.userB, me), eq(friendships.hiddenA, true)),
  ));
  return new Set(rows.map((r) => (r.a === me ? r.b : r.a)));
}

/** `me` pode lançar, convidar ou avisar `other`: são amigos e `other` não removeu `me`. */
export async function canInvolve(db: Db, me: string, other: string): Promise<boolean> {
  return (await areFriends(db, me, other)) && !(await removedBy(db, me)).has(other);
}

export function friendVisibility(me: string, other: string, hidden: boolean) {
  return me < other ? { hiddenA: hidden } : { hiddenB: hidden };
}

/** Ao adicionar pelo celular, restaura só a lista de quem adicionou. */
export async function ensureFriendship(db: Db, a: string, b: string): Promise<void> {
  if (a === b) return;
  await db
    .insert(friendships)
    .values({ id: newId(), ...orderedPair(a, b), createdAt: now() })
    .onConflictDoUpdate({
      target: [friendships.userA, friendships.userB],
      set: friendVisibility(a, b, false),
    });
}

export const friendOf = (userId: string) => or(
  and(eq(friendships.userA, userId), eq(friendships.hiddenA, false)),
  and(eq(friendships.userB, userId), eq(friendships.hiddenB, false)),
);
