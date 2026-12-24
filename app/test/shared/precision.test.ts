import { it, expect } from "vitest";
import { changeUnit, parseMoney, formatMoneyInput, CURRENCIES } from "../../src/shared/money";

it("preserva o valor ao trocar casas decimais sem inventar câmbio", () => {
  expect(changeUnit(1500, "BRL", "JPY")).toBe(15);
  expect(changeUnit(1501, "BRL", "JPY")).toBeNull();
  expect(changeUnit(1501, "BRL", "KWD")).toBe(15010);
  expect(parseMoney("1.234", "KWD")).toBe(1234);
  expect(parseMoney("1.234", "BRL")).toBe(123400);
  for (const currency of CURRENCIES)
    for (const minor of [1, 123, 12345, 99999999]) {
      expect(parseMoney(formatMoneyInput(minor, currency.code), currency.code)).toBe(minor);
    }
});
