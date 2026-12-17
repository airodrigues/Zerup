/** Datas de despesa recorrente. Tudo em dia de calendário (AAAA-MM-DD), sem fuso. */

export const REPEAT_INTERVALS = ["never", "daily", "weekly", "fortnightly", "monthly", "yearly"] as const;
export type RepeatInterval = (typeof REPEAT_INTERVALS)[number];

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { y: y!, m: m!, d: d! };
};
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function addDays(dateISO: string, days: number): string {
  const { y, m, d } = parse(dateISO);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** O dia do mês de uma data, para usar como âncora da recorrência. */
export const dayOf = (dateISO: string): number => parse(dateISO).d;

/**
 * A ocorrência seguinte. `anchorDay` é o dia do mês da despesa original: na
 * recorrência mensal ele é mantido, encostando no fim do mês quando não existe
 * (31 → 30 de novembro → 31 de dezembro), em vez de ir escorregando para trás.
 */
export function nextOccurrence(dateISO: string, interval: RepeatInterval, anchorDay: number): string {
  const { y, m } = parse(dateISO);
  switch (interval) {
    case "daily":
      return addDays(dateISO, 1);
    case "weekly":
      return addDays(dateISO, 7);
    case "fortnightly":
      return addDays(dateISO, 14);
    case "monthly": {
      const ny = m === 12 ? y + 1 : y;
      const nm = m === 12 ? 1 : m + 1;
      return iso(ny, nm, Math.min(anchorDay, daysInMonth(ny, nm)));
    }
    case "yearly":
      return iso(y + 1, m, Math.min(anchorDay, daysInMonth(y + 1, m)));
    case "never":
      return dateISO;
  }
}

/**
 * As ocorrências vencidas até hoje, a partir de `nextISO`, e a data que fica
 * agendada depois delas. `max` evita gerar milhares após um longo tempo parado.
 */
export function dueOccurrences(
  nextISO: string,
  todayISO: string,
  interval: RepeatInterval,
  anchorDay: number,
  max = 36,
): { dates: string[]; next: string } {
  const dates: string[] = [];
  let cursor = nextISO;
  if (interval === "never") return { dates, next: cursor };
  while (cursor <= todayISO && dates.length < max) {
    dates.push(cursor);
    cursor = nextOccurrence(cursor, interval, anchorDay);
  }
  return { dates, next: cursor };
}

/**
 * A primeira ocorrência depois de hoje. Usada ao ligar a repetição ou mudar a data
 * ou o intervalo: a repetição vale daqui para a frente e nunca preenche o passado.
 */
export function firstOccurrenceAfter(dateISO: string, interval: RepeatInterval, todayISO: string): string | null {
  if (interval === "never") return null;
  const anchor = dayOf(dateISO);
  let cursor = nextOccurrence(dateISO, interval, anchor);
  // teto de segurança: mesmo uma despesa diária de 30 anos atrás termina
  for (let i = 0; cursor <= todayISO && i < 12_000; i++) cursor = nextOccurrence(cursor, interval, anchor);
  return cursor;
}
