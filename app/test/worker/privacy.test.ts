import { it, expect } from "vitest";
import { addAndJoin, call, OWNER, ownerCookie } from "./helpers";

it("protege a exportação, exige confirmação e revoga o acesso sem expor credenciais", async () => {
  await ownerCookie();
  const email = "conta@zerup.test",
    password = "4071";
  const t = (await call("POST", "/api/access/code", { body: { email, purpose: "register" } })).body;
  const { cookie } = await call("POST", "/api/access/confirm", {
    body: { id: t.id, code: t.demoCode, name: "Visitante", password },
  });
  expect((await call("GET", "/api/privacy/export")).status).toBe(401);
  const data = (await call("GET", "/api/privacy/export", { cookie })).body;
  expect(data.profile.email).toBe(email);
  expect(data.profile.passwordHash).toBeUndefined();
  expect(
    (await call("POST", "/api/privacy/erase", { cookie, body: { password: "incorreta", confirm: "ZERUP" } })).status,
  ).toBe(403);
  expect((await call("POST", "/api/privacy/erase", { cookie, body: { password, confirm: "ZERUP" } })).status).toBe(
    200,
  );
  expect((await call("GET", "/api/me", { cookie })).status).toBe(401);
  expect((await call("POST", "/api/auth/login", { body: { phone: email, password } })).status).toBe(401);
  const ops = (await call("GET", "/api/ops")).body;
  expect(ops.accounts).toBe(1);
  expect(ops.usage.mail).toBe(1);
  expect(JSON.stringify(ops)).not.toContain(email);
});

it("não deixa um grupo sem responsável ao excluir a conta", async () => {
  const cookie = await ownerCookie();
  const bia = await addAndJoin(cookie, { name: "Bia", phone: "11987652001" });
  const group = await call("POST", "/api/groups", { cookie, body: { name: "Teste de gestão", memberIds: [bia.id] } });
  expect(group.status).toBe(200);
  const result = await call("POST", "/api/privacy/erase", {
    cookie,
    body: { password: OWNER.password, confirm: "ZERUP" },
  });
  expect(result.status).toBe(409);
  expect((await call("GET", "/api/me", { cookie })).status).toBe(200);
});
