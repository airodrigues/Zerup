import { and, eq, gt, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { emailCodes } from "../db/schema";
import { fail, type Ctx } from "./http";
import { now, safeEqual, sha256Hex } from "./ids";

export const INVALID_CODE = "Código inválido ou vencido. Solicite outro código se precisar.";

/** O que a tela devolve para provar que a pessoa recebeu o e-mail. */
export const ticketSchema = z.object({ id: z.string().uuid(), code: z.string().regex(/^\d{8}$/) });
type Ticket = z.infer<typeof ticketSchema>;

/** Confere o código e conta a tentativa. Ainda não o consome. */
export async function checkCode(c: Ctx, { id, code }: Ticket) {
  const [ticket] = await c.var.db
    .update(emailCodes)
    .set({ tries: sql`tries+1` })
    .where(and(eq(emailCodes.id, id), gt(emailCodes.expiresAt, now()), lt(emailCodes.tries, 5)))
    .returning();
  if (!ticket || !safeEqual(ticket.digest, await sha256Hex(id + code))) fail("invalid", INVALID_CODE);
  return ticket;
}

/** Consome o código. De dois pedidos simultâneos, só um passa. */
export async function spendCode(c: Ctx, id: string) {
  const used = await c.var.db
    .delete(emailCodes)
    .where(and(eq(emailCodes.id, id), gt(emailCodes.expiresAt, now())))
    .returning();
  if (!used.length) fail("invalid", INVALID_CODE);
}
