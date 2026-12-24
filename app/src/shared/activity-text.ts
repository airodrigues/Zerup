import { en } from "./locale";
import { formatMoney } from "./money";
import type { ActivityData, ActivityKind } from "./schemas";

/**
 * As frases do feed de atividade. Ficam aqui, e não só nas telas, porque a
 * notificação do celular é montada no servidor e precisa dizer a mesma coisa.
 */
export const FRASES_ATIVIDADE = en ? {
  expense_created: (q:string,d:string)=>q+" added “"+d+"”",
  expense_updated: (q:string,d:string)=>q+" edited “"+d+"”",
  expense_deleted: (q:string,d:string)=>q+" deleted “"+d+"”",
  expense_restored: (q:string,d:string)=>q+" restored “"+d+"”",
  payment_created: (q:string)=>q+" recorded a payment",
  comment_added: (q:string,d:string)=>q+" commented on “"+d+"”",
  group_created: (q:string,g:string)=>q+" created “"+g+"”",
  group_joined: (p:string,g:string)=>p+" joined “"+g+"”",
  reminder: (q:string)=>q+" sent a reminder",
  payment_reported: (q:string)=>q+" reported a payment",
  payment_disputed: (q:string)=>q+" did not recognize a payment",
  invite_accepted: (q:string)=>q+" accepted the invitation",
  join_requested: (q:string,g:string)=>q+" asked to join “"+g+"”",
} : {
  expense_created: (q: string, d: string) => `${q} lançou “${d}”`,
  expense_updated: (q: string, d: string) => `${q} editou “${d}”`,
  expense_deleted: (q: string, d: string) => `${q} excluiu “${d}”`,
  expense_restored: (q: string, d: string) => `${q} restaurou “${d}”`,
  payment_created: (q: string) => `${q} registrou um acerto`,
  comment_added: (q: string, d: string) => `${q} comentou em “${d}”`,
  group_created: (q: string, g: string) => `${q} criou o grupo “${g}”`,
  group_joined: (p: string, g: string) => `${p} entrou no grupo “${g}”`,
  reminder: (q: string) => `${q} mandou um lembrete`,
  payment_reported: (q: string) => `${q} informou um pagamento`,
  payment_disputed: (q: string) => `${q} não reconheceu um pagamento`,
  invite_accepted: (q: string) => `${q} aceitou o convite`,
  join_requested: (q: string, g: string) => `${q} pediu para entrar em “${g}”`,
};

export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

/** `quem` já vem pronto: "Você" na tela de quem fez, o primeiro nome para os outros. */
export function activitySentence(kind: ActivityKind, quem: string, data: ActivityData): string {
  const d = data.description ?? "";
  switch (kind) {
    case "expense_created":
      return FRASES_ATIVIDADE.expense_created(quem, d);
    case "expense_updated":
      return FRASES_ATIVIDADE.expense_updated(quem, d);
    case "expense_deleted":
      return FRASES_ATIVIDADE.expense_deleted(quem, d);
    case "expense_restored":
      return FRASES_ATIVIDADE.expense_restored(quem, d);
    case "payment_created":
      return FRASES_ATIVIDADE.payment_created(quem);
    case "comment_added":
      return FRASES_ATIVIDADE.comment_added(quem, d);
    case "group_created":
      return FRASES_ATIVIDADE.group_created(quem, data.groupName ?? "");
    case "group_joined":
      return FRASES_ATIVIDADE.group_joined(data.personName ? firstName(data.personName) : quem, data.groupName ?? "");
    case "group_closed":
      return en ? "Group closed · View payments" : "Conta encerrada · Ver seus acertos";
    case "join_requested":
      return FRASES_ATIVIDADE.join_requested(quem, data.groupName ?? "");
    case "reminder":
    case "payment_reported":
    case "payment_disputed":
    case "invite_accepted":
      return FRASES_ATIVIDADE[kind](quem);
  }
}

/** O nome do grupo já está na frase destes avisos; repetir embaixo seria ruído. */
export const namesGroup = (kind: ActivityKind) => kind === "group_created" || kind === "group_joined" || kind === "join_requested";

/** Onde a pessoa resolve o assunto do aviso. */
export function activityUrl(item: { kind: ActivityKind; actorId: string; expenseId?: string | null; groupId?: string | null }): string {
  if (item.kind === "payment_reported") return "/grupos";
  if (item.expenseId) return `/despesas/${item.expenseId}`;
  if (item.groupId) return `/grupos/${item.groupId}` + (item.kind === "group_closed" ? "?acertos=1" : "");
  return ["reminder", "payment_disputed", "invite_accepted"].includes(item.kind) ? `/amigos/${item.actorId}` : "/atividade";
}

export type PushNote = { title: string; body: string; url: string; tag: string };

const cortar = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** A notificação de um fato: a frase no título, valor e grupo (ou o comentário) embaixo. */
export function activityNote(fact: {
  kind: ActivityKind;
  actorId: string;
  actorName: string;
  expenseId?: string | null;
  groupId?: string | null;
  data?: ActivityData;
}): PushNote {
  const data = fact.data ?? {};
  const partes: string[] = [];
  if (fact.kind === "comment_added" && data.text) partes.push(`“${data.text}”`);
  else if (fact.kind === "reminder") partes.push("Abra o Zerup para ver o que falta acertar.");
  else if (data.costMinor && data.currency) partes.push(formatMoney(data.costMinor, data.currency));
  if (data.groupName && !namesGroup(fact.kind)) partes.push(data.groupName);
  const corpo = partes.join(", ") + (fact.kind === "payment_reported" ? (en ? ". Confirm if you received it." : ". Confirme se você recebeu.") : "");
  return {
    title: cortar(activitySentence(fact.kind, firstName(fact.actorName), data), 110),
    body: cortar(corpo, 180),
    url: activityUrl(fact),
    // mesma etiqueta = a notificação nova troca a antiga do mesmo assunto, em vez de empilhar
    tag: fact.expenseId ?? fact.groupId ?? `${fact.kind}-${fact.actorId}`,
  };
}
