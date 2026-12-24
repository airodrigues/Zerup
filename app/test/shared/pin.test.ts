import { expect, it } from "vitest";
import { pinSchema } from "../../src/shared/schemas";

const ok = (pin: string) => pinSchema.safeParse(pin).success;

it("o PIN tem exatamente quatro números e mantém o zero à esquerda", () => {
  expect(pinSchema.parse("0427")).toBe("0427");
  for (const pin of ["", "427", "04271", "04a7", " 427", "٠٤٢٧"]) expect(ok(pin), pin).toBe(false);
});

it("recusa os PINs que qualquer um tenta primeiro", () => {
  for (const pin of ["0000", "7777", "1234", "0123", "6789", "4321", "9876", "1212", "2580"]) expect(ok(pin), pin).toBe(false);
  for (const pin of ["1235", "1221", "7391", "9012"]) expect(ok(pin), pin).toBe(true);
});
