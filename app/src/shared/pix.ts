import { z } from "zod";
import { normalizePhone } from "./phone";

export const pixTypes = ["Celular", "CPF", "CNPJ", "E-mail", "Aleatória"] as const;
export type PixType = typeof pixTypes[number];
export const pixSchema = z.object({
  type: z.enum(pixTypes),
  key: z.string().trim().min(1).max(100),
  city: z.string().trim().min(2).max(60),
  /** Mostrar também antes do fechamento e fora de grupo. Ausente nas chaves salvas quando isso não existia. */
  anytime: z.boolean().optional(),
});
export type Pix = z.infer<typeof pixSchema>;
/** `onlyClosed`: há chave, mas quem recebe só a mostra depois do fechamento do grupo. */
export type PixPayment = { key: string; code: string } | { onlyClosed: true } | null;

function validDocument(digits: string, size: number) {
  if (digits.length !== size || /^(\d)\1+$/.test(digits)) return false;
  for (let n = size - 2; n < size; n++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Number(digits[i]) * (size === 11 ? n + 1 - i : 2 + (n - i - 1) % 8);
    if (Number(digits[n]) !== (11 - sum % 11) % 11 % 10) return false;
  }
  return true;
}

export function normalizeKey(type: PixType, raw: string): string | null {
  const key = raw.trim();
  if (type === "Celular") {
    if (![11, 13].includes(key.replace(/\D/g, "").length)) return null;
    const phone = normalizePhone(key);
    return phone && /^\+55[1-9]{2}9\d{8}$/.test(phone) ? phone : null;
  }
  if (type === "E-mail") return key.length <= 77 && /^[\x21-\x7e]+$/.test(key) && z.email().safeParse(key).success ? key.toLowerCase() : null;
  if (type === "Aleatória") return /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(key) ? key.toLowerCase() : null;
  const digits = key.replace(/[.\/\s-]/g, "");
  return /^\d+$/.test(digits) && validDocument(digits, type === "CPF" ? 11 : 14) ? digits : null;
}

export const pixText = (text: string, limit: number) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim().slice(0, limit).trim();

const field = (id: string, value: string) => id + String(value.length).padStart(2, "0") + value;

// BR Code estático, campos ASCII. O CRC inclui o identificador e tamanho do próprio campo.
export function pixCode(pix: Pix, name: string, cents: number): string {
  const amount = (cents / 100).toFixed(2);
  if (!Number.isSafeInteger(cents) || cents <= 0 || amount.length > 13) throw new Error("Valor inválido para Pix.");
  const data = "000201" + field("26", field("00", "br.gov.bcb.pix") + field("01", pix.key)) +
    "520400005303986" + field("54", amount) + "5802BR" + field("59", pixText(name, 25) || "Recebedor") +
    field("60", pixText(pix.city, 15).toUpperCase()) + "62070503***6304";
  let crc = 0xffff;
  for (const char of data) {
    crc ^= char.charCodeAt(0) << 8;
    for (let i = 0; i < 8; i++) crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff;
  }
  return data + crc.toString(16).toUpperCase().padStart(4, "0");
}
