import { describe, expect, it } from "vitest";
import { personalMessage, whatsappLink, wifiInviteUrl } from "../../src/shared/invite-text";

describe("convites em Wi-Fi", () => {
  it.each(["192.168.31.200", "10.10.4.2", "172.31.40.10"])("preserva porta e convite de %s", (ip) => {
    const url = wifiInviteUrl(`http://${ip}:5186/convite/abc123`, "teste.local");
    expect(url).toBe("http://teste.local:5186/convite/abc123");
    const message = personalMessage("Bia", "Churrasco", url, true);
    const share = new URL(whatsappLink("+5511999990000", message));
    expect(share.searchParams.get("text")?.split("\n\n").at(-1)).toBe(url);
  });

  it.each(["https://zerup.example/convite/abc", "http://127.0.0.1:5186/g/abc",
    "http://192.168.0.1.example/g/abc", "https://192.168.31.200/g/abc", "http://172.32.2.2/g/abc"])(
    "mantém o endereço original de %s", (url) => expect(wifiInviteUrl(url, "teste.local")).toBe(url),
  );
});
import {
  createWhatsappGroupLink,
  expenseShareText,
  groupInviteText,
  parseWhatsappGroupLink,
  reminderText,
} from "../../src/shared/whatsapp";

describe("parseWhatsappGroupLink", () => {
  it.each([
    "https://chat.whatsapp.com/AbCdEf123456GhIjKlMnOp",
    "chat.whatsapp.com/AbCdEf123456GhIjKlMnOp",
    "  https://chat.whatsapp.com/AbCdEf123456GhIjKlMnOp?mode=ac_t  ",
    "Entre no grupo: https://chat.whatsapp.com/AbCdEf123456GhIjKlMnOp obrigado",
    "http://chat.whatsapp.com/invite/AbCdEf123456GhIjKlMnOp",
  ])("aceita %j", (input) => {
    expect(parseWhatsappGroupLink(input)).toBe("https://chat.whatsapp.com/AbCdEf123456GhIjKlMnOp");
  });

  it.each([
    "",
    "https://wa.me/5511987654321",
    "https://chat.whatsapp.com/",
    "https://chat.whatsapp.com/abc",
    "https://chat.whatsapp.com.evil.example/AbCdEf123456GhIjKlMnOp",
    "https://evil.example/chat.whatsapp.com/AbCdEf123456GhIjKlMnOp",
    "javascript:alert(1)//chat.whatsapp.com/AbCdEf123456GhIjKlMnOp",
  ])("recusa %j", (input) => {
    expect(parseWhatsappGroupLink(input)).toBeNull();
  });
});

describe("links e textos", () => {
  it("monta o endereço de criação de grupo com os números em dígitos", () => {
    expect(createWhatsappGroupLink(["+5511987654321", "+5521998760002"])).toBe(
      "https://api.whatsapp.com/create/group?participants=5511987654321,5521998760002",
    );
  });

  it("resumo de despesa traz descrição, valor, quem pagou e as partes", () => {
    const texto = expenseShareText({
      description: "Mercado",
      total: "R$ 90,00",
      date: "30 de novembro de 2026",
      groupName: "Casa",
      payers: ["Alê"],
      parts: [
        { name: "Alê", owed: "R$ 30,00" },
        { name: "Bia", owed: "R$ 30,00" },
      ],
      url: "https://zerup.test/despesas/1",
    });
    expect(texto).toContain("Mercado");
    expect(texto).toContain("R$ 90,00");
    expect(texto).toContain("Alê pagou");
    expect(texto).toContain("Bia: R$ 30,00");
    expect(texto).toContain("https://zerup.test/despesas/1");
  });

  it("lembrete é direto e sem cobrança agressiva", () => {
    const texto = reminderText({ firstName: "Bia", amounts: ["R$ 48,13"], url: "https://zerup.test" });
    expect(texto).toContain("Bia");
    expect(texto).toContain("R$ 48,13");
    expect(texto).toContain("https://zerup.test");
  });

  it("convite de grupo traz o nome do grupo e o link", () => {
    const texto = groupInviteText({ groupName: "Viagem", url: "https://zerup.test/g/abc" });
    expect(texto).toContain("Viagem");
    expect(texto).toContain("https://zerup.test/g/abc");
  });
});
