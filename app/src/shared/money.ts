import { en, locale } from "./locale";
/**
 * Dinheiro é sempre um inteiro na menor unidade da moeda (centavos, no real).
 * Nenhuma conta de valor usa ponto flutuante.
 */

export type Currency = { code: string; name: string; symbol: string; decimals: number };

export const CURRENCIES: Currency[] = [
  { code: "BRL", name: "Real", symbol: "R$", decimals: 2 },
  { code: "USD", name: "Dólar americano", symbol: "US$", decimals: 2 },
  { code: "EUR", name: "Euro", symbol: "€", decimals: 2 },
  { code: "ARS", name: "Peso argentino", symbol: "ARS", decimals: 2 },
  { code: "CLP", name: "Peso chileno", symbol: "CLP", decimals: 0 },
  { code: "UYU", name: "Peso uruguaio", symbol: "UYU", decimals: 2 },
  { code: "PYG", name: "Guarani", symbol: "PYG", decimals: 0 },
  { code: "COP", name: "Peso colombiano", symbol: "COP", decimals: 2 },
  { code: "MXN", name: "Peso mexicano", symbol: "MXN", decimals: 2 },
  { code: "PEN", name: "Sol peruano", symbol: "PEN", decimals: 2 },
  { code: "GBP", name: "Libra esterlina", symbol: "£", decimals: 2 },
  { code: "CHF", name: "Franco suíço", symbol: "CHF", decimals: 2 },
  { code: "CAD", name: "Dólar canadense", symbol: "CA$", decimals: 2 },
  { code: "AUD", name: "Dólar australiano", symbol: "AU$", decimals: 2 },
  { code:"KWD", name:"Dinar kuwaitiano", symbol:"KWD", decimals:3 },
  { code:"BHD", name:"Dinar bareinita", symbol:"BHD", decimals:3 },
  { code:"INR", name:"Rupia indiana", symbol:"₹", decimals:2 },
  { code:"NZD", name:"Dólar neozelandês", symbol:"NZ$", decimals:2 },
  { code:"JPY", name: "Iene", symbol: "JP¥", decimals: 0 },
  { code: "CNY", name: "Yuan", symbol: "CN¥", decimals: 2 },
];

const BY_CODE = new Map(CURRENCIES.map((c) => [c.code, c]));

export const currencyOf = (code: string): Currency | undefined => BY_CODE.get(code);

/** Maior valor aceito numa despesa: evita perder precisão em somas. */
export const MAX_MINOR = 99_999_999_999;

/**
 * Lê o que a pessoa digitou ("12,50", "1.234,56", "R$ 12") e devolve unidades
 * mínimas, ou `null` se não for um valor válido para aquela moeda.
 */
export function parseMoney(input: string, code: string): number | null {
  const decimals = currencyOf(code)?.decimals ?? 2;
  // tira espaços e um símbolo de moeda na frente ("R$", "US$", "€"); o resto tem de ser só número
  const s = input
    .trim()
    .replace(/^(?:[A-Za-z]{1,3}\$|[A-Z]{3}|[$€£¥])\s*/, "")
    .replace(/\s/g, "");
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  let intPart = s;
  let fracPart = "";

  if (lastComma !== -1 && lastDot !== -1) {
    // os dois aparecem: o último é o separador decimal, o outro é de milhar
    const dec = Math.max(lastComma, lastDot);
    intPart = s.slice(0, dec);
    fracPart = s.slice(dec + 1);
  } else if (lastComma !== -1) {
    if (s.indexOf(",") !== lastComma) return null;
    intPart = s.slice(0, lastComma);
    fracPart = s.slice(lastComma + 1);
    if (fracPart === "" || intPart === "") return null;
  } else if (lastDot !== -1) {
    // só ponto: "12.50" é decimal; "1.000" e "1.000.000" são milhar (padrão brasileiro)
    const groups = s.split(".");
    const allThousands = !(decimals === 3 && groups.length === 2) && groups.length > 1 && groups.slice(1).every((g) => g.length === 3) && groups[0]!.length <= 3;
    if (!allThousands) {
      if (groups.length !== 2) return null;
      intPart = groups[0]!;
      fracPart = groups[1]!;
      if (fracPart === "" || intPart === "") return null;
    }
  }

  const intDigits = intPart.replace(/[.,]/g, "");
  if (!/^\d+$/.test(intDigits) || !/^\d*$/.test(fracPart)) return null;
  // separador de milhar, quando usado, tem de estar no lugar certo
  if (/[.,]/.test(intPart) && !/^\d{1,3}([.,]\d{3})+$/.test(intPart)) return null;
  if (fracPart.length > decimals) return null;

  const minor = Number(intDigits) * 10 ** decimals + Number(fracPart.padEnd(decimals, "0") || "0");
  if (!Number.isSafeInteger(minor) || minor > MAX_MINOR) return null;
  return minor;
}

const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(minor: number, code: string): string {
  const cur = currencyOf(code);
  const decimals = cur?.decimals ?? 2;
  let f = formatters.get(code);
  if (!f) {
    f = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatters.set(code, f);
  }
  return f.format(minor / 10 ** decimals);
}

/** Valor sem símbolo, para preencher campo de edição ("12,50"). */
export function formatMoneyInput(minor: number, code: string): string {
  const decimals = currencyOf(code)?.decimals ?? 2;
  const abs = Math.abs(minor);
  const int = Math.floor(abs / 10 ** decimals).toString();
  if (decimals === 0) return int;
  const frac = (abs % 10 ** decimals).toString().padStart(decimals, "0");
  return int+(en?".":",")+frac;
}

/**
 * Reparte `total` em inteiros proporcionais a `weights`, somando exatamente `total`.
 * O que sobra do arredondamento vai, uma unidade por vez, para quem ficou com o
 * maior resto; em empate, para quem vem primeiro na lista.
 */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0) return [];
  if (sum <= 0) return weights.map(() => 0);

  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const base: number[] = [];
  const rests: { i: number; rest: bigint }[] = [];
  let given = 0;
  const bigSum = BigInt(sum);
  for (let i = 0; i < weights.length; i++) {
    const exact = BigInt(abs) * BigInt(weights[i]!);
    const q = Number(exact / bigSum);
    base.push(q);
    given += q;
    rests.push({ i, rest: exact % bigSum });
  }
  let left = abs - given;
  rests.sort((a, b) => (a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1));
  for (const r of rests) {
    if (left <= 0) break;
    if (weights[r.i]! <= 0) continue;
    base[r.i]! += 1;
    left -= 1;
  }
  return base.map((v) => (v === 0 ? 0 : v * sign));
}

/** Mantém a quantia digitada ao mudar a unidade decimal, sem aplicar câmbio nem arredondar. */
export function changeUnit(value:number,from:string,to:string):number|null {
  const a=currencyOf(from), b=currencyOf(to);
  if(!a || !b) return null;
  const result=value * 10**b.decimals / 10**a.decimals;
  return Number.isSafeInteger(result) && Math.abs(result)<=MAX_MINOR ? result : null;
}
