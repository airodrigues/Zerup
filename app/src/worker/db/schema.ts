import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** Colunas comuns a tudo que é editável: datas em ms e versão para edição concorrente. */
const tracked = {
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  version: integer("version").notNull().default(1),
};

export const REGISTRATION_STATUSES = ["confirmed", "invited", "dummy"] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    /** E.164. Em contato, foi digitado por quem o cadastrou (`createdBy`) e não identifica ninguém. */
    phone: text("phone"),
    /** O celular entra na conta. Só nas contas anteriores ao cadastro por e-mail e na da instalação. */
    phoneLogin: integer("phone_login", { mode: "boolean" }).notNull().default(false),
    email: text("email").unique(),
    googleSub: text("google_sub").unique(),
    erasedAt: integer("erased_at"),
    name: text("name").notNull(),
    passwordHash: text("password_hash"),
    passwordSalt: text("password_salt"),
    passwordIters: integer("password_iters"),
    registrationStatus: text("registration_status", { enum: REGISTRATION_STATUSES }).notNull().default("dummy"),
    // Identificador da conta. Um participante sem conta não pode iniciar sessão.
    accountId: text("account_id").unique(),
    pix: text("pix"),
    defaultCurrency: text("default_currency").notNull().default("BRL"),
    avatarKey: text("avatar_key"),
    /** Quem cadastrou o contato local. Não autoriza recuperação da conta. */
    createdBy: text("created_by"),
    ...tracked,
  },
  (t) => [
    uniqueIndex("users_phone_login").on(t.phone).where(sql`${t.phoneLogin} = 1`),
    uniqueIndex("users_contact_phone").on(t.createdBy, t.phone).where(sql`${t.phoneLogin} = 0`),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    /** SHA-256 do token; o token em si só existe no cookie. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const passkeys = sqliteTable(
  "passkeys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    publicKey: text("public_key").notNull(),
    counter: integer("counter").notNull(),
    label: text("label").notNull(),
    createdAt: integer("created_at").notNull(),
    lastUsedAt: integer("last_used_at"),
  },
  (t) => [index("passkeys_user_idx").on(t.userId)],
);

/** Sem sessão = entrada. No cadastro, somente a sessão que iniciou a operação pode concluí-la. */
export const challenges = sqliteTable(
  "passkey_challenges",
  {
    id: text("id").primaryKey(),
    challenge: text("challenge").notNull(),
    sessionId: text("session_id").references(() => sessions.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("passkey_expires_idx").on(t.expiresAt), index("passkey_session_idx").on(t.sessionId)],
);

export const INVITE_KINDS = ["invite", "reset"] as const;
export type InviteKind = (typeof INVITE_KINDS)[number];

export const invites = sqliteTable(
  "invites",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull(),
    /** Convites pessoais podem levar diretamente a um grupo. */
    groupId: text("group_id").references(() => groups.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    kind: text("kind", { enum: INVITE_KINDS }).notNull(),
    expiresAt: integer("expires_at").notNull(),
    usedAt: integer("used_at"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [uniqueIndex("invites_token_unique").on(t.tokenHash), index("invites_user_idx").on(t.userId), index("invites_group_idx").on(t.groupId)],
);

export const friendships = sqliteTable(
  "friendships",
  {
    id: text("id").primaryKey(),
    /** Par sempre ordenado (user_a < user_b) para a amizade existir uma única vez. */
    userA: text("user_a")
      .notNull()
      .references(() => users.id),
    userB: text("user_b")
      .notNull()
      .references(() => users.id),
    /** Cada lado controla a própria lista, sem perder o vínculo do histórico. */
    hiddenA: integer("hidden_a", { mode: "boolean" }).notNull().default(false),
    hiddenB: integer("hidden_b", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("friendships_pair_unique").on(t.userA, t.userB),
    index("friendships_b_idx").on(t.userB),
    check("friendships_ordered", sql`${t.userA} < ${t.userB}`),
  ],
);

export const GROUP_TYPES = ["home", "trip", "couple", "friends", "event", "other"] as const;
export type GroupType = (typeof GROUP_TYPES)[number];

export const groups = sqliteTable("groups", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  groupType: text("group_type", { enum: GROUP_TYPES }).notNull().default("other"),
  closedAt: integer("closed_at"),
  simplifyByDefault: integer("simplify_by_default", { mode: "boolean" }).notNull().default(false),
  /** Divisão sugerida ao lançar despesa neste grupo (JSON de SplitInput). */
  defaultSplit: text("default_split"),
  whiteboard: text("whiteboard"),
  whiteboardUpdatedAt: integer("whiteboard_updated_at"),
  whiteboardUpdatedBy: text("whiteboard_updated_by"),
  whiteboardVersion: integer("whiteboard_version").notNull().default(0),
  whatsappUrl: text("whatsapp_url"),
  inviteCode: text("invite_code"),
  inviteExpiresAt: integer("invite_expires_at"),
  autoJoin: integer("auto_join", { mode: "boolean" }).notNull().default(false),
  avatarKey: text("avatar_key"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  deletedAt: integer("deleted_at"),
  deletedBy: text("deleted_by"),
  ...tracked,
});

export const groupMembers = sqliteTable(
  "group_members",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    addedBy: text("added_by"),
    createdAt: integer("created_at").notNull(),
    archivedAt: integer("archived_at"),
  },
  (t) => [uniqueIndex("group_members_pk").on(t.groupId, t.userId), index("group_members_user_idx").on(t.userId)],
);

export const SPLIT_TYPE_VALUES = ["equal", "exact", "percent", "shares", "adjustment", "itemized", "payment"] as const;
export const REPEAT_INTERVALS = ["never", "daily", "weekly", "fortnightly", "monthly", "yearly"] as const;
export type RepeatInterval = (typeof REPEAT_INTERVALS)[number];

export const expenses = sqliteTable(
  "expenses",
  {
    id: text("id").primaryKey(),
    /** Gerado por quem cria; reenviar a mesma criação não duplica. */
    guid: text("guid").notNull(),
    /** Nulo: despesa entre amigos, fora de grupo. */
    groupId: text("group_id").references(() => groups.id),
    description: text("description").notNull(),
    costMinor: integer("cost_minor").notNull(),
    currencyCode: text("currency_code").notNull(),
    /** Dia de calendário, AAAA-MM-DD. */
    date: text("date").notNull(),
    categoryId: text("category_id").notNull().default("geral"),
    notes: text("notes"),
    /** Acerto entre duas pessoas, e não um gasto. */
    isPayment: integer("is_payment", { mode: "boolean" }).notNull().default(false),
    splitType: text("split_type", { enum: SPLIT_TYPE_VALUES }).notNull(),
    /** O que a pessoa digitou na divisão (JSON de SplitInput), para a edição reabrir igual. */
    splitInput: text("split_input"),
    creationMethod: text("creation_method"),
    repeatInterval: text("repeat_interval", { enum: REPEAT_INTERVALS }).notNull().default("never"),
    nextRepeatDate: text("next_repeat_date"),
    reminderDays: integer("reminder_days"),
    /** Despesa-modelo da qual esta foi gerada, numa recorrência. */
    repeatOf: text("repeat_of"),
    receiptKey: text("receipt_key"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    updatedBy: text("updated_by"),
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
    ...tracked,
  },
  (t) => [
    uniqueIndex("expenses_guid_unique").on(t.guid),
    index("expenses_group_idx").on(t.groupId, t.date),
    index("expenses_date_idx").on(t.date),
  ],
);

export const shares = sqliteTable(
  "shares",
  {
    expenseId: text("expense_id")
      .notNull()
      .references(() => expenses.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    paidMinor: integer("paid_minor").notNull().default(0),
    owedMinor: integer("owed_minor").notNull().default(0),
  },
  (t) => [uniqueIndex("shares_pk").on(t.expenseId, t.userId), index("shares_user_idx").on(t.userId)],
);

export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    expenseId: text("expense_id")
      .notNull()
      .references(() => expenses.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(),
    deletedAt: integer("deleted_at"),
  },
  (t) => [index("comments_expense_idx").on(t.expenseId, t.createdAt)],
);

export const ACTIVITY_KINDS = [
  "expense_created",
  "expense_updated",
  "expense_deleted",
  "expense_restored",
  "payment_created",
  "comment_added",
  "group_created",
  "group_joined",
  "group_closed",
  "reminder",
  "payment_reported",
  "payment_disputed",
  "invite_accepted",
  "join_requested",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** Atividade em leque: uma linha por destinatário, gravada junto com o fato. */
export const activity = sqliteTable(
  "activity",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    actorId: text("actor_id")
      .notNull()
      .references(() => users.id),
    kind: text("kind", { enum: ACTIVITY_KINDS }).notNull(),
    expenseId: text("expense_id"),
    groupId: text("group_id"),
    /** O que é preciso para mostrar a linha sem novas consultas (descrição, valor, nome do grupo). */
    data: text("data").notNull().default("{}"),
    createdAt: integer("created_at").notNull(),
    readAt: integer("read_at"),
  },
  (t) => [index("activity_user_idx").on(t.userId, t.createdAt)],
);

/**
 * Aparelhos que recebem notificação. Cada assinatura pertence a uma sessão:
 * quando a sessão acaba (sair, troca de senha), o aparelho para de receber.
 */
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    sessionId: text("session_id").notNull(),
    /** Endereço no serviço de push do navegador; identifica o aparelho. */
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [uniqueIndex("push_endpoint_unique").on(t.endpoint), index("push_user_idx").on(t.userId)],
);

export type UserRow = typeof users.$inferSelect;
export type GroupRow = typeof groups.$inferSelect;
export type ExpenseRow = typeof expenses.$inferSelect;
export type ShareDbRow = typeof shares.$inferSelect;

// A participação pode ser anterior à conta. Pedidos nunca concedem acesso sozinhos.
export const accessRequests = sqliteTable("access_requests", {
  id: text("id").primaryKey(),
  groupId: text("group_id").notNull().references(() => groups.id),
  requester: text("requester").notNull().references(() => users.id),
  participant: text("participant").references(() => users.id),
  inviteId: text("invite_id").references(() => invites.id),
  code: text("code"),
  expiresAt: integer("expires_at").notNull(),
}, t => [uniqueIndex("request_member").on(t.groupId, t.requester)]);

export const revisions = sqliteTable("expense_revisions", {
  expenseId: text("expense_id").notNull().references(() => expenses.id),
  version: integer("version").notNull(),
  editor: text("editor").notNull().references(() => users.id),
  at: integer("at").notNull(),
  previous: text("previous").notNull(),
}, t => [uniqueIndex("revision_number").on(t.expenseId, t.version)]);

export const reports = sqliteTable("payment_reports", {
  id: text("id").primaryKey(),
  guid: text("guid").notNull().unique(),
  groupId: text("group_id").references(() => groups.id),
  payer: text("payer").notNull().references(() => users.id),
  creditor: text("creditor").notNull().references(() => users.id),
  amount: integer("amount").notNull(),
  currency: text("currency").notNull(),
  date: text("date").notNull(),
  notes: text("notes"),
  status: text("status", {enum:["pending","confirmed","disputed","cancelled"]}).notNull(),
  createdAt: integer("created_at").notNull(),
  resolvedAt: integer("resolved_at"),
}, t => [index("reports_creditor").on(t.creditor,t.status), index("reports_payer").on(t.payer,t.status)]);

export const departures = sqliteTable("departures", {
  groupId: text("group_id").notNull().references(() => groups.id),
  userId: text("user_id").notNull().references(() => users.id),
  leftAt: integer("left_at").notNull(),
}, t => [uniqueIndex("left_group").on(t.groupId,t.userId)]);

export const emailCodes = sqliteTable("email_codes", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  purpose: text("purpose").notNull(),
  userId: text("user_id"),
  digest: text("digest").notNull(),
  tries: integer("tries").notNull().default(0),
  expiresAt: integer("expires_at").notNull(),
}, t => [uniqueIndex("one_email_code").on(t.email,t.purpose), index("code_expiry").on(t.expiresAt)]);

export const guestLinks = sqliteTable("live_guests", {
  digest: text("digest").primaryKey(),
  liveId: text("live_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id),
  expiresAt: integer("expires_at").notNull(),
}, t => [uniqueIndex("guest_seat").on(t.liveId,t.userId)]);

export const counters = sqliteTable("usage_counts", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  expiresAt: integer("expires_at").notNull(),
});
