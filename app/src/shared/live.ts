import { z } from "zod";
import type { BillAdjustment, BillItem } from "./itemized";
import { MAX_MINOR } from "./money";
import { currencyCodeSchema, dateSchema, nameSchema } from "./schemas";

/** Divisão ao vivo: o estado de uma sessão, como o Durable Object guarda e transmite. */

export type LiveParticipant = { id: string; name: string };

export type LiveState = {
  id: string;
  title: string;
  currencyCode: string;
  groupId: string | null;
  creatorId: string;
  payerId: string;
  date: string;
  items: BillItem[];
  adjustments: BillAdjustment[];
  participants: LiveParticipant[];
  /** Preenchido quando a sessão é fechada e vira despesa. */
  closedExpenseId: string | null;
  /** Fechamento em andamento: ninguém marca mais nada enquanto a despesa é gravada. */
  frozen?: boolean;
  createdAt: number;
};

/** Como a despesa gerada guarda a conta, para ser mostrada depois. */
export type ItemizedSplit = { type: "itemized"; items: BillItem[]; adjustments: BillAdjustment[] };

const itemName = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(z.string().min(1).max(80));

export const liveItemSchema = z.object({ name: itemName, amountMinor: z.number().int().positive().max(MAX_MINOR) });

export const liveAdjustmentSchema = z.object({
  name: itemName,
  amountMinor: z
    .number()
    .int()
    .min(-MAX_MINOR)
    .max(MAX_MINOR)
    .refine((n) => n !== 0),
});

export const createLiveSchema = z.object({
  title: z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, " "))
    .pipe(z.string().min(1).max(120)),
  currencyCode: currencyCodeSchema,
  date: dateSchema,
  groupId: z.string().min(1).max(64).nullable().optional(),
  friendIds: z.array(z.string().min(1).max(64)).max(100).default([]),
  payerId: z.string().min(1).max(64),
  items: z.array(liveItemSchema).min(1).max(200),
  adjustments: z.array(liveAdjustmentSchema).max(20).default([]),
});
export type CreateLiveInput = z.input<typeof createLiveSchema>;

export const claimSchema = z.object({
  itemId: z.string().min(1).max(64),
  /** Só quem criou a sessão pode marcar por outra pessoa. */
  userId: z.string().min(1).max(64).optional(),
  on: z.boolean(),
});

export const livePersonSchema = z.object({ name: nameSchema, phone: z.string().optional().nullable() });

/** Mensagens que o servidor manda pelo WebSocket. */
export type LiveServerMessage = { type: "state"; state: LiveState } | { type: "gone" };
