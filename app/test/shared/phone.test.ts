import { describe, expect, it } from "vitest";
import { formatPhone, formatPhoneInput, maskPhone, normalizePhone, whatsappNumber } from "../../src/shared/phone";

describe("normalizePhone", () => {
  it.each([
    "11987654321",
    "(11) 98765-4321",
    "011987654321",
    "5511987654321",
    "+55 11 98765-4321",
    "+55 (11) 98765 4321",
    "1187654321", // celular antigo, sem o nono dígito
    "55 11 8765-4321",
    "0 11 98765 4321",
  ])("%s vira +5511987654321", (input) => {
    expect(normalizePhone(input)).toBe("+5511987654321");
  });

  it("fixo não ganha o nono dígito", () => {
    expect(normalizePhone("1132654321")).toBe("+551132654321");
    expect(normalizePhone("(11) 3265-4321")).toBe("+551132654321");
  });

  it("aceita número internacional com +", () => {
    expect(normalizePhone("+1 415 555 2671")).toBe("+14155552671");
    expect(normalizePhone("+351 912 345 678")).toBe("+351912345678");
  });

  it.each(["", "   ", "123", "abc", "99999999999999999", "+", "+12", "987654321", "0000000000", "1198765432a1"])(
    "%j é inválido",
    (input) => {
      expect(normalizePhone(input)).toBeNull();
    },
  );

  it("DDD inexistente é inválido", () => {
    expect(normalizePhone("0098765-4321")).toBeNull();
    expect(normalizePhone("10987654321")).toBeNull();
  });
});

describe("exibição", () => {
  it("formata celular e fixo do Brasil", () => {
    expect(formatPhone("+5511987654321")).toBe("(11) 98765-4321");
    expect(formatPhone("+551132654321")).toBe("(11) 3265-4321");
  });
  it("mantém internacional como está", () => {
    expect(formatPhone("+14155552671")).toBe("+14155552671");
  });
  it("mascara o meio do número", () => {
    expect(maskPhone("+5511987654321")).toBe("(11) 9••••-4321");
  });
  it("número para wa.me tem só dígitos", () => {
    expect(whatsappNumber("+5511987654321")).toBe("5511987654321");
  });
});

describe("formatPhoneInput", () => {
  it.each([
    ["", ""],
    ["1", "(1"],
    ["11", "(11"],
    ["119", "(11) 9"],
    ["119876", "(11) 9876"],
    ["1198765", "(11) 9876-5"],
    ["1198765432", "(11) 9876-5432"],
    ["1132654321", "(11) 3265-4321"],
    ["11987654321", "(11) 98765-4321"],
    ["11987654321999", "(11) 98765-4321"],
    ["(11) 98765-4321", "(11) 98765-4321"],
    ["+1 415 555", "+1 415 555"],
  ])("%j vira %j", (entrada, saida) => {
    expect(formatPhoneInput(entrada)).toBe(saida);
  });

  it("o que sai formatado continua normalizando para o mesmo número", () => {
    expect(normalizePhone(formatPhoneInput("11987654321"))).toBe("+5511987654321");
  });
});
