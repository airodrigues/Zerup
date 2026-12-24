import { locale } from "../shared/locale";
import { formatMoney } from "../shared/money";
import type { Money } from "../shared/schemas";
import { t } from "./strings";

/** Hoje, no fuso de quem usa, como AAAA-MM-DD. */
export function hojeISO(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

const diaMes = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
const diaMesAno = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dataHora = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** "30 de nov." → dia e mês separados, para a coluna de data das listas. */
export function partesDaData(iso: string): { dia: string; mes: string } {
  const partes = diaMes.formatToParts(parse(iso));
  return {
    dia: partes.find((p) => p.type === "day")?.value ?? "",
    mes: (partes.find((p) => p.type === "month")?.value ?? "").replace(".", ""),
  };
}

export const dataLonga = (iso: string) => diaMesAno.format(parse(iso));
export const instante = (ms: number) => dataHora.format(new Date(ms));

export type Tom = "receber" | "pagar" | "neutro";

export const tomDe = (amountMinor: number): Tom => (amountMinor > 0 ? "receber" : amountMinor < 0 ? "pagar" : "neutro");

/** "te deve R$ 30,00" / "você deve R$ 30,00", do ponto de vista de quem está logado. */
export function textoSaldo(m: Money): string {
  const v = formatMoney(Math.abs(m.amountMinor), m.currency);
  return m.amountMinor > 0 ? t.saldo.teDeve(v) : t.saldo.voceDeve(v);
}

/** Para o líquido num grupo: "você recebe" em vez de "te deve". */
export function textoLiquido(m: Money): string {
  const v = formatMoney(Math.abs(m.amountMinor), m.currency);
  return m.amountMinor > 0 ? t.saldo.voceRecebe(v) : t.saldo.voceDeve(v);
}

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;
