import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { codeMessage, setMailTransport, type MailMessage } from "../../src/worker/lib/mail";
import { call, PASSWORD } from "../worker/helpers";

// Este conjunto roda com o modo de teste desligado: é o código que vai para o ar.
let sent: MailMessage[] = [];
beforeEach(() => {
  sent = [];
  setMailTransport(async (m) => { sent.push(m); });
});
afterEach(() => setMailTransport(null));

const ask = (email: string, purpose = "register") => call("POST", "/api/access/code", { body: { email, purpose } });
const codeIn = (m: MailMessage) => m.text.match(/\b\d{8}\b/)![0];
async function register(email: string) {
  const { id } = (await ask(email)).body;
  const res = await call("POST", "/api/access/confirm", { body: { id, code: codeIn(sent.at(-1)!), name: "Ana", password: PASSWORD } });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
}

it("o código chega só pelo e-mail e cria a conta", async () => {
  const res = await ask("ana@example.com");
  expect(res.status).toBe(200);
  expect(Object.keys(res.body)).toEqual(["id"]);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ to: "ana@example.com", from: { name: "Zerup" } });
  expect(sent[0]!.html).toContain(codeIn(sent[0]!));
  await register("ana2@example.com");
});

it("quem tenta cadastrar um e-mail que já tem conta recebe um aviso, e a tela não revela isso", async () => {
  await register("bia@example.com");
  const known = await ask("bia@example.com");
  const unknown = await ask("ninguem@example.com");
  expect([known.status, Object.keys(known.body)]).toEqual([unknown.status, Object.keys(unknown.body)]);
  const notice = sent.find((m) => m.to === "bia@example.com" && m.subject.includes("já tem"))!;
  expect(notice.text).toContain("https://zerup.test/entrar?login=1");
  expect(notice.text).not.toMatch(/\b\d{8}\b/);
});

it("recuperar a senha envia o código só para quem tem conta, com a mesma resposta", async () => {
  await register("caio@example.com");
  sent = [];
  const unknown = await ask("nada@example.com", "reset");
  const known = await ask("caio@example.com", "reset");
  expect([unknown.status, Object.keys(unknown.body)]).toEqual([known.status, Object.keys(known.body)]);
  await vi.waitFor(() => expect(sent.map((m) => m.to)).toEqual(["caio@example.com"]));
  const done = await call("POST", "/api/access/confirm", { body: { id: known.body.id, code: codeIn(sent[0]!), password: "6302" } });
  expect(done.body.reset).toBe(true);
});

it("falha do serviço de e-mail é informada no cadastro", async () => {
  setMailTransport(async () => { throw Object.assign(new Error("x"), { code: "E_SENDER_NOT_VERIFIED" }); });
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await ask("duda@example.com")).status).toBe(503);
  // o registro ajuda a operar sem guardar o endereço nem o código
  expect(JSON.stringify(errors.mock.calls)).toContain("E_SENDER_NOT_VERIFIED");
  expect(JSON.stringify(errors.mock.calls)).not.toContain("duda@example.com");
  errors.mockRestore();
});

it("o painel técnico exige a chave", async () => {
  expect((await call("GET", "/api/ops")).status).toBe(403);
});

it("cada mensagem diz para que serve o código", () => {
  const text = (purpose: "register" | "reset" | "link") => codeMessage(purpose, "12345678").text;
  expect(text("register")).toContain("criar sua conta");
  expect(text("reset")).toContain("trocar seu PIN");
  expect(text("link")).toContain("vincular este e-mail");
  expect(codeMessage("reset", "12345678").subject).toContain("12345678");
});
