import { it, expect } from "vitest";
import { call, ownerCookie } from "./helpers";

const email = "ana@zerup.test";
const password = "TesteZerup!42";
const code = (purpose: string, cookie?: string) =>
  call("POST", "/api/access/code", { body: { email, purpose }, cookie });
const confirm = (ticket: any, cookie?: string) =>
  call("POST", "/api/access/confirm", {
    body: { id: ticket.id, code: ticket.demoCode, password, name: "Ana" },
    cookie,
  });
it("cadastro por e-mail, uso único, login sem celular e recuperação invalidam sessões", async () => {
  await ownerCookie();
  const ticket = (await code("register")).body;
  const first = await confirm(ticket);
  expect(first.status, JSON.stringify(first.body)).toBe(200);
  expect(first.body.user.phone).toBeNull();
  expect((await confirm(ticket)).status).toBe(400);
  const login = await call("POST", "/api/auth/login", { body: { phone: email.toUpperCase(), password } });
  expect(login.status).toBe(200);
  const reset = (await code("reset")).body;
  expect(
    (
      await call("POST", "/api/access/confirm", {
        body: { id: reset.id, code: reset.demoCode, password: "OutraSenha123!" },
      })
    ).body.reset,
  ).toBe(true);
  expect((await call("GET", "/api/me", { cookie: login.cookie })).status).toBe(401);
  expect((await call("POST", "/api/auth/login", { body: { phone: email, password } })).status).toBe(401);
});
it("vínculo de e-mail só na sessão da conta original", async () => {
  const cookie = await ownerCookie();
  const t = (await call("POST", "/api/access/code", { cookie, body: { email: "link@zerup.test", purpose: "link" } }))
    .body;
  expect((await confirm(t)).status).toBe(403);
  expect((await confirm(t, cookie)).body.user.email).toBe("link@zerup.test");
});
it("limita tentativas e restringe simulação a endereços de teste", async () => {
  expect(
    (await call("POST", "/api/access/code", { body: { email: "a@example.com", purpose: "register" } })).status,
  ).toBe(400);
  const t = (await code("register")).body;
  for (let i = 0; i < 5; i++) await confirm({ ...t, demoCode: t.demoCode === "99999999" ? "88888888" : "99999999" });
  expect((await confirm(t)).status).toBe(400);
});

it("substitui o código anterior e limita o volume por endereço", async () => {
  const send = () => call("POST", "/api/access/code", { body: { email: "volume@zerup.test", purpose: "register" } });
  const first = (await send()).body;
  await send();
  expect((await confirm(first)).status).toBe(400);
  for (let n = 0; n < 6; n++) expect((await send()).status).toBe(200);
  expect((await send()).status).toBe(423);
});
