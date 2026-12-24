import type { InviteKind } from "./schemas";
import { whatsappNumber } from "./phone";

declare const __ZERUP_WIFI_HOST__: string;

/** No teste em Wi-Fi o WhatsApp pode interpretar um IPv4 como telefone.
 * O link direto e o QR continuam independentes da resolução de nomes. */
export function wifiInviteUrl(url: string, host = typeof __ZERUP_WIFI_HOST__ === "string" ? __ZERUP_WIFI_HOST__ : "") {
  if (!host || !/^[a-z0-9-]+\.local$/i.test(host)) return url;
  const parsed = new URL(url);
  if (parsed.protocol !== "http:" || !/^(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(parsed.hostname)
      || !/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname)) return url;
  parsed.hostname = host;
  return parsed.href;
}

/** Texto que vai pronto na conversa do WhatsApp. */
export function inviteMessage(kind: InviteKind, inviterName: string, url: string): string {
  const link = wifiInviteUrl(url);
  if (kind === "reset") {
    return `Entre de novo no Zerup. O link é só seu, vale uma vez e por 24 horas.\n\n${link}`;
  }
  return `${inviterName} te chamou para dividir as contas no Zerup. É só tocar no link para entrar, sem senha. Ele é só seu, vale uma vez e por 7 dias.\n\n${link}`;
}

export function personalMessage(inviter: string, group: string, url: string, firstAccess: boolean): string {
  const note = firstAccess
    ? "É só tocar no link para entrar, sem senha. Ele é só seu, vale uma vez e por 7 dias."
    : "Abra o grupo com sua conta do Zerup.";
  return `${inviter} adicionou você ao grupo “${group}” no Zerup.\n\n${note}\n\n${wifiInviteUrl(url)}`;
}

/** Abre a conversa com aquele número já com o texto digitado. */
export function whatsappLink(phoneE164: string, text: string): string {
  return `https://wa.me/${whatsappNumber(phoneE164)}?text=${encodeURIComponent(text)}`;
}

/** Abre o WhatsApp para a pessoa escolher a conversa. */
export function whatsappShareLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
