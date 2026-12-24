import { expect, it } from "vitest";
import { CATEGORIES } from "../../src/shared/categories";

it("em viagem, o que mais se lança vem primeiro: comida, transporte e só depois casa", () => {
  expect([...new Set(CATEGORIES.map((c) => c.group))]).toEqual(["Geral", "Comida e bebida", "Transporte", "Lazer", "Casa", "Vida"]);
});
