import { describe, expect, it } from "vitest";
import { toCsv } from "../../src/shared/csv";
import { dueOccurrences, nextOccurrence } from "../../src/shared/recurrence";

describe("nextOccurrence", () => {
  it("diária, semanal e quinzenal somam dias", () => {
    expect(nextOccurrence("2026-11-30", "daily", 30)).toBe("2026-12-01");
    expect(nextOccurrence("2026-11-30", "weekly", 30)).toBe("2026-12-07");
    expect(nextOccurrence("2026-12-25", "fortnightly", 25)).toBe("2027-01-08");
  });

  it("mensal mantém o dia original e encosta no fim do mês", () => {
    expect(nextOccurrence("2026-10-31", "monthly", 31)).toBe("2026-11-30");
    expect(nextOccurrence("2026-11-30", "monthly", 31)).toBe("2026-12-31");
    expect(nextOccurrence("2027-01-31", "monthly", 31)).toBe("2027-02-28");
    expect(nextOccurrence("2027-02-28", "monthly", 31)).toBe("2027-03-31");
    expect(nextOccurrence("2026-12-15", "monthly", 15)).toBe("2027-01-15");
  });

  it("anual trata 29 de fevereiro", () => {
    expect(nextOccurrence("2028-02-29", "yearly", 29)).toBe("2029-02-28");
    expect(nextOccurrence("2026-11-30", "yearly", 30)).toBe("2027-11-30");
  });
});

describe("dueOccurrences", () => {
  it("nada vence antes da data", () => {
    expect(dueOccurrences("2026-12-31", "2026-12-30", "monthly", 31)).toEqual({ dates: [], next: "2026-12-31" });
  });

  it("devolve todas as atrasadas e a próxima", () => {
    expect(dueOccurrences("2026-11-30", "2027-02-01", "monthly", 31)).toEqual({
      dates: ["2026-11-30", "2026-12-31", "2027-01-31"],
      next: "2027-02-28",
    });
    expect(dueOccurrences("2026-11-30", "2026-11-30", "weekly", 30)).toEqual({ dates: ["2026-11-30"], next: "2026-12-07" });
  });

  it("tem teto, para um atraso enorme não gerar milhares", () => {
    const r = dueOccurrences("2020-01-01", "2026-11-30", "daily", 1, 10);
    expect(r.dates).toHaveLength(10);
    expect(r.next).toBe("2020-01-11");
  });
});

describe("toCsv", () => {
  it("usa ponto e vírgula, CRLF e BOM", () => {
    expect(toCsv([["Data", "Valor"], ["2026-11-30", 12]])).toBe("﻿Data;Valor\r\n2026-11-30;12\r\n");
  });

  it("protege separador, aspas e quebra de linha", () => {
    const csv = toCsv([["Pizza; grande", 'Dito "Zé"', "linha\nquebrada"]]);
    expect(csv).toBe('﻿"Pizza; grande";"Dito ""Zé""";"linha\nquebrada"\r\n');
  });

  it("texto que parece fórmula ganha apóstrofo; número negativo continua número", () => {
    expect(toCsv([["=SOMA(A1)", "+55", "@x", "-comando", -12.5]])).toBe("﻿'=SOMA(A1);'+55;'@x;'-comando;-12,5\r\n");
  });
});

describe("firstOccurrenceAfter", () => {
  it("pula tudo que já passou e devolve a primeira data depois de hoje", async () => {
    const { firstOccurrenceAfter } = await import("../../src/shared/recurrence");
    expect(firstOccurrenceAfter("2026-10-31", "monthly", "2026-11-30")).toBe("2026-12-31");
    expect(firstOccurrenceAfter("2026-10-31", "monthly", "2026-11-29")).toBe("2026-11-30");
    expect(firstOccurrenceAfter("2020-01-01", "weekly", "2026-11-30")! > "2026-11-30").toBe(true);
    expect(firstOccurrenceAfter("2030-01-15", "yearly", "2026-11-30")).toBe("2031-01-15");
    expect(firstOccurrenceAfter("2026-10-31", "never", "2026-11-30")).toBeNull();
  });
});
