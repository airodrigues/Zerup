import { currencyOf, MAX_MINOR, parseMoney } from "./money";

/**
 * Leitura de recibo por foto. O modelo de visão devolve um JSON; nada do que ele
 * diz é confiável até passar por `normalizeReceipt`, que confere tipos, converte
 * valores para unidades mínimas e aponta o que não fecha. O resultado é sempre
 * uma sugestão que a pessoa revisa antes de salvar.
 */

export type ReceiptLine = { name: string; amountMinor: number };

export type ReceiptWarning = "no_items" | "no_total" | "sum_mismatch";

export type ReceiptSuggestion = {
  merchant: string | null;
  /** AAAA-MM-DD */
  date: string | null;
  totalMinor: number | null;
  items: ReceiptLine[];
  /** Taxa de serviço, couvert, gorjeta (positivo) ou desconto (negativo). */
  adjustments: ReceiptLine[];
  warnings: ReceiptWarning[];
};

export const RECEIPT_PROMPT = `Você lê fotos de recibos, cupons fiscais e contas de restaurante do Brasil e devolve os dados em JSON.

Regras:
- Responda só com o JSON, sem texto antes ou depois.
- "merchant": nome do estabelecimento como aparece, ou null.
- "date": data da compra no formato AAAA-MM-DD, ou null se não estiver legível.
- "total": valor total a pagar, como número com ponto decimal (ex.: 96.5), ou null.
- "items": uma entrada por linha de produto, com "name" e "amount". "amount" é o valor TOTAL daquela linha (quantidade vezes preço unitário), nunca o preço unitário.
- "adjustments": taxa de serviço, couvert, gorjeta e acréscimos com "amount" positivo; descontos com "amount" negativo.
- Não invente itens. Se uma linha estiver ilegível, deixe de fora.
- Não inclua em "items" linhas de subtotal, total, troco, forma de pagamento ou impostos informativos.`;

export const RECEIPT_SCHEMA = {
  type: "object",
  properties: {
    merchant: { type: ["string", "null"] },
    date: { type: ["string", "null"] },
    total: { type: ["number", "null"] },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, amount: { type: "number" } },
        required: ["name", "amount"],
      },
    },
    adjustments: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, amount: { type: "number" } },
        required: ["name", "amount"],
      },
    },
  },
  required: ["merchant", "date", "total", "items", "adjustments"],
} as const;

/** Acha o primeiro objeto JSON dentro de um texto (o modelo às vezes embrulha em ```json). */
export function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** Valor vindo do modelo (número ou texto) em unidades mínimas, com sinal. `null` se não der para confiar. */
function toMinor(value: unknown, currency: string): number | null {
  const decimals = currencyOf(currency)?.decimals ?? 2;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    // arredonda na fronteira: daqui em diante só existem inteiros
    const minor = Math.round(value * 10 ** decimals);
    return Math.abs(minor) <= MAX_MINOR ? minor : null;
  }
  if (typeof value === "string") {
    const s = value.trim();
    const negative = /^[-−(]/.test(s);
    const parsed = parseMoney(s.replace(/^[-−(]\s*/, "").replace(/\)$/, ""), currency);
    return parsed === null ? null : negative ? -parsed : parsed;
  }
  return null;
}

function toDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const s = value.trim();
  let y: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  // quatro dígitos primeiro: com a ordem inversa, "2026" casaria como "20"
  const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/.exec(s);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (br) [d, m, y] = [Number(br[1]), Number(br[2]), Number(br[3]!.length === 2 ? `20${br[3]}` : br[3])];
  else return null;
  const out = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const t = Date.parse(`${out}T00:00:00Z`);
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== out) return null;
  if (y < 2000 || y > 2100) return null;
  return out;
}

function lines(value: unknown, currency: string, allowNegative: boolean): ReceiptLine[] {
  if (!Array.isArray(value)) return [];
  const out: ReceiptLine[] = [];
  for (const raw of value.slice(0, 100)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim().replace(/\s+/g, " ").slice(0, 80) : "";
    const amountMinor = toMinor(r.amount, currency);
    if (!name || amountMinor === null || amountMinor === 0) continue;
    if (!allowNegative && amountMinor < 0) continue;
    out.push({ name, amountMinor });
  }
  return out;
}

/** Transforma a resposta do modelo numa sugestão segura de usar. Nunca lança. */
export function normalizeReceipt(raw: unknown, currency: string): ReceiptSuggestion {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const merchant = typeof r.merchant === "string" && r.merchant.trim() ? r.merchant.trim().replace(/\s+/g, " ").slice(0, 120) : null;
  const total = toMinor(r.total, currency);
  const items = lines(r.items, currency, false);
  const adjustments = lines(r.adjustments, currency, true);

  const warnings: ReceiptWarning[] = [];
  const totalMinor = total !== null && total > 0 ? total : null;
  if (items.length === 0) warnings.push("no_items");
  if (totalMinor === null) warnings.push("no_total");
  const sum = items.reduce((s, i) => s + i.amountMinor, 0) + adjustments.reduce((s, a) => s + a.amountMinor, 0);
  if (items.length > 0 && totalMinor !== null && sum !== totalMinor) warnings.push("sum_mismatch");

  return { merchant, date: toDate(r.date), totalMinor, items, adjustments, warnings };
}
