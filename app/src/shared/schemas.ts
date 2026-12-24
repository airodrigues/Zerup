import { z } from "zod";
import type { Debt } from "./balances";
import type { BillAdjustment, BillItem } from "./itemized";
import { isCategory } from "./categories";
import { currencyOf, MAX_MINOR } from "./money";
import { REPEAT_INTERVALS, type RepeatInterval } from "./recurrence";
import type { SplitInput } from "./split";

/** Regras de entrada compartilhadas entre a API (validação) e o app (tipos e formulários). */

export const nameSchema = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(z.string().min(1).max(60));

export const PIN_LENGTH = 4;
/** Os que qualquer um tenta primeiro: repetidos, em sequência, em pares e a coluna do meio do teclado. */
export const obviousPin = (pin: string) =>
  /^(.)\1{3}$|^(..)\2$/.test(pin) || pin === "2580" || "01234567890".includes(pin) || "09876543210".includes(pin);
/** O PIN da conta. Contas antigas ainda podem ter uma senha longa: o login aceita as duas. */
export const pinSchema = z.string().regex(/^[0-9]{4}$/).refine((pin) => !obviousPin(pin));

export const currencyCodeSchema = z.string().refine((c) => currencyOf(c) !== undefined);

export const setupSchema = z.object({
  token: z.string().min(1),
  name: nameSchema,
  phone: z.string(),
  password: pinSchema,
});

export const loginSchema = z.object({
  phone: z.string().trim().max(254),
  password: z.string().min(1).max(200),
});

export const updateMeSchema = z
  .object({
    name: nameSchema.optional(),
    defaultCurrency: currencyCodeSchema.optional(),
  })
  .refine((v) => v.name !== undefined || v.defaultCurrency !== undefined);

export const changePasswordSchema = z.object({
  /** Dispensada para quem ainda não tem senha (entrou pelo link de convite). */
  current: z.string().min(1).max(200).optional(),
  next: pinSchema,
});

export const addPersonSchema = z.object({
  name: nameSchema,
  phone: z.string().optional().nullable(),
});

export const updatePersonSchema = z
  .object({ name: nameSchema.optional(), phone: z.string().nullable().optional() })
  .refine((v) => v.name !== undefined || v.phone !== undefined);


export type RegistrationStatus = "confirmed" | "invited" | "dummy";
export type InviteKind = "invite" | "reset";

/** Como uma pessoa aparece para as outras. */
export type Person = {
  id: string;
  name: string;
  phone: string | null;
  registrationStatus: RegistrationStatus;
};

/** A própria conta de quem está logado. */
export type Me = Person & {
  email?: string | null;
  /** Falso para quem entrou pelo link e ainda não criou senha. */
  hasPassword: boolean;
  defaultCurrency: string;
};

export type InviteInfo = {
  name: string;
  phoneMasked: string;
  kind: InviteKind;
  inviterName: string;
  groupName: string | null;
  trip: boolean;
  /** O link basta para entrar. Falso quando a pessoa precisa de uma conta própria. */
  direct: boolean;
};

export type InviteLink = {
  url: string;
  whatsappUrl: string;
  kind: InviteKind;
};

export type ApiErrorCode =
  | "unauthorized"
  | "invalid"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "gone"
  | "locked"
  | "unavailable"
  | "internal";

/* ---------- Grupos, despesas e saldos ---------- */

export const GROUP_TYPES = ["home", "trip", "couple", "friends", "event", "other"] as const;
export type GroupType = (typeof GROUP_TYPES)[number];

const idSchema = z.string().min(1).max(64);
/** Identificador gerado por quem cria. Os prefixos usados pelo próprio servidor são reservados. */
const guidSchema = z
  .string()
  .min(8)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/)
  .refine((g) => !/^(rec-|ao-vivo-|acerto-)/.test(g));
const amountSchema = z.number().int().min(0).max(MAX_MINOR);
const amountMapSchema = z.record(idSchema, amountSchema);

export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => {
    const t = Date.parse(`${d}T00:00:00Z`);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
  });

export const splitInputSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("equal"), userIds: z.array(idSchema).min(1).max(200) }),
  z.object({ type: z.literal("exact"), amounts: amountMapSchema }),
  z.object({ type: z.literal("percent"), percents: amountMapSchema }),
  z.object({ type: z.literal("shares"), shares: amountMapSchema }),
  z.object({ type: z.literal("adjustment"), adjustments: amountMapSchema }),
]);

export const createGroupSchema = z.object({
  name: nameSchema,
  groupType: z.enum(GROUP_TYPES).default("other"),
  memberIds: z.array(idSchema).max(200).default([]),
});

export const updateGroupSchema = z.object({
  name: nameSchema.optional(),
  groupType: z.enum(GROUP_TYPES).optional(),
  simplifyByDefault: z.boolean().optional(),
  /** Link de convite do grupo de WhatsApp; `null` desvincula. */
  whatsappUrl: z.string().max(300).nullable().optional(),
  /** Divisão sugerida nas próximas despesas do grupo; `null` volta ao padrão (igual). */
  defaultSplit: splitInputSchema.nullable().optional(),
  version: z.number().int(),
});

export const notesSchema = z.object({ text: z.string().max(5000), version: z.number().int() });

export const commentSchema = z.object({
  body: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1).max(1000)),
});

export const settleAllSchema = z.object({ friendId: idSchema, date: dateSchema });

export const addMemberSchema = z.object({ personId: idSchema });
export const removeFriendSchema = z.object({ groupIds: z.array(idSchema).max(80).default([]) });
export const personalInviteSchema = z.union([addMemberSchema.strict(), z.object({ name: nameSchema, phone: z.string().optional() }).strict()]);
export type PersonalInviteInput = z.input<typeof personalInviteSchema>;
export type PersonalInvite = { person: Person; url: string; whatsappUrl: string; kind: "invite" | "member" };

export const expenseInputSchema = z.object({
  guid: guidSchema,
  groupId: idSchema.nullable().optional(),
  description: z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, " "))
    .pipe(z.string().min(1).max(120)),
  costMinor: z.number().int().positive().max(MAX_MINOR),
  currencyCode: currencyCodeSchema,
  date: dateSchema,
  categoryId: z.string().refine(isCategory).optional(),
  notes: z.string().max(2000).nullable().optional(),
  /** Quanto cada pessoa pagou; soma tem de dar o custo. */
  paid: amountMapSchema,
  split: splitInputSchema,
  /** Repetição: a despesa volta sozinha a cada período. Ausente na edição mantém o que estava. */
  repeatInterval: z.enum(REPEAT_INTERVALS).optional(),
  /** Só na edição: a versão em que a pessoa se baseou. */
  version: z.number().int().optional(),
});
export type ExpenseInput = z.input<typeof expenseInputSchema>;

export const paymentInputSchema = z.object({
  guid: guidSchema,
  groupId: idSchema.nullable().optional(),
  fromUserId: idSchema,
  toUserId: idSchema,
  amountMinor: z.number().int().positive().max(MAX_MINOR),
  currencyCode: currencyCodeSchema,
  date: dateSchema,
  notes: z.string().max(2000).nullable().optional(),
});
export type PaymentInput = z.input<typeof paymentInputSchema>;

/** Valor numa moeda. Em saldo, positivo quer dizer "a receber". */
export type Money = { currency: string; amountMinor: number };

export type ShareDto = { userId: string; paidMinor: number; owedMinor: number };

export type ExpenseDto = {
  id: string;
  guid: string;
  groupId: string | null;
  description: string;
  costMinor: number;
  currencyCode: string;
  date: string;
  categoryId: string;
  notes: string | null;
  isPayment: boolean;
  splitType: string;
  /** A divisão como foi digitada; em despesa vinda da divisão ao vivo, a conta por itens. */
  split: SplitInput | { type: "itemized"; items: BillItem[]; adjustments: BillAdjustment[] } | null;
  shares: ShareDto[];
  repeatInterval: RepeatInterval;
  /** Quando a próxima ocorrência será gerada, se a despesa se repete. */
  nextRepeatDate: string | null;
  /** Em ocorrência gerada: a despesa recorrente de origem. */
  repeatOf: string | null;
  hasReceipt: boolean;
  createdBy: string;
  updatedBy: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  version: number;
};

export type GroupTotals = {
  currencies: {
    currency: string;
    totalMinor: number;
    byCategory: { categoryId: string; amountMinor: number }[];
    byDay: { date: string; amountMinor: number }[];
    byMonth: { month: string; amountMinor: number }[];
    byPerson: { userId: string; name: string; paidMinor: number; owedMinor: number }[];
    byDayPerson: { date: string; userId: string; amountMinor: number }[];
  }[];
};

export type ExpenseList = {
  expenses: ExpenseDto[];
  people: Person[];
  /** A lista mostra só as mais recentes; há despesas mais antigas que ficaram de fora. */
  truncated: boolean;
};

export type GroupSummary = {
  id: string;
  name: string;
  groupType: GroupType;
  memberCount: number;
  /** Nomes dos outros participantes (sem quem está logado), em ordem alfabética. */
  memberNames: string[];
  /** Líquido de quem está logado neste grupo, por moeda. */
  myBalances: Money[];
  deletedAt: number | null;
  /** Fora da lista principal, só para quem está logado. */
  archived: boolean;
  version: number;
};

export type DebtDto = Debt & { currency: string };

export type GroupNotes = { text: string; version: number; updatedAt: number | null; updatedByName: string | null };

export type GroupDetail = GroupSummary & {
  closedAt: number | null;
  canClose: boolean;
  creatorId: string;
  autoJoin: boolean;
  requests: { id: string; name: string; participant: string | null }[];
  hasPending: boolean;
  /** Há despesas ou acertos registrados, mesmo que os saldos estejam zerados. */
  hasActivity: boolean;
  pendingInviteIds: string[];
  simplifyByDefault: boolean;
  whatsappUrl: string | null;
  notes: GroupNotes;
  /** Código do link de convite do grupo, se houver um ativo. */
  inviteCode: string | null;
  defaultSplit: SplitInput | null;
  members: (Person & { balances: Money[]; hasActivity: boolean })[];
  /** Quem saiu do grupo e ainda aparece nos lançamentos. */
  former: (Person & { balances: Money[] })[];
  /** Quem deve a quem, só o que cabe a quem está logado resolver. */
  debts: DebtDto[];
  /** Quem deve a quem no grupo inteiro, para consulta. */
  transfers: DebtDto[];
};

export type FriendBalance = { person: Person; balances: Money[] };

export type BalancesOverview = { friends: FriendBalance[]; totals: Money[] };

/** O que impede a exclusão da conta e o que será excluído junto. */
export type ErasurePlan = { transfer: { id: string; name: string }[]; remove: string[]; balances: boolean; reports: boolean };

export type FriendDetail = {
  /** Falso para quem só se conhece por um grupo. */
  friend: boolean;
  /** Quem convidou pode mandar um novo link: a pessoa entrou e não salvou e-mail nem biometria. */
  reopen: boolean;
  removed: boolean;
  removableGroups: { id: string; name: string }[];
  person: Person;
  balances: Money[];
  /** O saldo aberto por contexto: fora de grupo (`groupId` nulo) e cada grupo em comum. */
  contexts: { groupId: string | null; groupName: string | null; balances: Money[] }[];
};

export type CommentDto = { id: string; userId: string; userName: string; body: string; createdAt: number };

export type ActivityKind =
  | "expense_created"
  | "expense_updated"
  | "expense_deleted"
  | "expense_restored"
  | "payment_created"
  | "comment_added"
  | "group_created"
  | "group_joined"
  | "group_closed"
  | "reminder"
  | "payment_reported"
  | "payment_disputed"
  | "invite_accepted"
  | "join_requested";

export type ActivityData = {
  description?: string;
  costMinor?: number;
  currency?: string;
  groupName?: string;
  personName?: string;
  text?: string;
  /** Pagamento informado a que o aviso se refere. */
  report?: string;
};

export type ActivityItem = {
  id: string;
  kind: ActivityKind;
  actor: { id: string; name: string };
  expenseId: string | null;
  groupId: string | null;
  data: ActivityData;
  createdAt: number;
  read: boolean;
};

export type ActivityFeed = { items: ActivityItem[]; unread: number };

export type GroupInviteInfo = { autoJoin: boolean; groupId: string; groupName: string; memberCount: number; alreadyMember: boolean };
