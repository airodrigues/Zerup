import { whatsappNumber } from "./phone";

/**
 * O Zerup conversa com o WhatsApp só por links: nada é publicado sozinho.
 * Cada função aqui monta um endereço ou um texto que a pessoa confirma lá.
 */

/**
 * Extrai um link de convite de grupo do que a pessoa colou e devolve na forma
 * `https://chat.whatsapp.com/<código>`. Qualquer outro endereço é recusado.
 */
export function parseWhatsappGroupLink(input: string): string | null {
  const m = /(?:^|[\s"'(<])(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{16,64})(?=$|[\s"')>?#])/.exec(
    ` ${input.trim()} `,
  );
  return m ? `https://chat.whatsapp.com/${m[1]}` : null;
}

/**
 * Endereço que abre o WhatsApp já criando um grupo com aquelas pessoas.
 * O formato veio da análise do app original; fora do app nativo ele ainda
 * precisa ser conferido num aparelho real.
 */
export function createWhatsappGroupLink(phonesE164: string[]): string {
  return `https://api.whatsapp.com/create/group?participants=${phonesE164.map(whatsappNumber).join(",")}`;
}

export function expenseShareText(e: {
  description: string;
  total: string;
  date: string;
  groupName: string | null;
  payers: string[];
  parts: { name: string; owed: string }[];
  url: string;
}): string {
  const pagou = e.payers.length === 1 ? `${e.payers[0]} pagou` : `${e.payers.join(", ")} pagaram`;
  return [
    `*${e.description}*: ${e.total}`,
    `${e.date}${e.groupName ? `, ${e.groupName}` : ""}`,
    pagou,
    "",
    ...e.parts.map((p) => `${p.name}: ${p.owed}`),
    "",
    e.url,
  ].join("\n");
}

export function reminderText(r: { firstName: string; amounts: string[]; url: string }): string {
  return `Oi, ${r.firstName}! Passando para lembrar do nosso acerto no Zerup: ${r.amounts.join(" e ")}.\n${r.url}`;
}

export function groupInviteText(g: { groupName: string; url: string }): string {
  return `Entre no grupo "${g.groupName}" no Zerup para a gente dividir as contas:\n${g.url}`;
}

export function groupDescriptionText(g: { groupName: string; url: string }): string {
  return `Contas do grupo "${g.groupName}" no Zerup: ${g.url}`;
}
