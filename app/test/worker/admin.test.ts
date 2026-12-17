import { env, exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { sha256Hex } from "../../src/worker/lib/ids";
import { addAndJoin, call, db, ORIGIN, OWNER, ownerCookie } from "./helpers";

it("recupera apenas o administrador, uma vez, e invalida as sessões antigas", async () => {
  const cookie = await ownerCookie();
  const id = (await call("GET", "/api/me", { cookie })).body.user.id;
  const code = "a9f0".repeat(8);
  const digest = await sha256Hex("zerup-admin:" + code);
  const path = "/api/setup/admin";
  const body = { phone: OWNER.phone, code, password: "019357" };
  const t = Date.now();
  await db().prepare(`INSERT INTO invites (id,token_hash,user_id,created_by,kind,expires_at,created_at)
    VALUES (?,?,?,?, 'reset',?,?)`).bind("admin-test", digest, id, id, t - 1, t - 1000).run();
  expect((await call("POST", path, { body })).status).toBe(403);
  await db().prepare("UPDATE invites SET expires_at=? WHERE id='admin-test'").bind(t + 60000).run();
  for (const password of ["01935", "0193572", "01935a", "01935 ", 193570]) {
    expect((await call("POST", path, { body: { ...body, password } })).status).toBe(400);
  }
  expect((await call("POST", path, { body: { ...body, phone: "11998761111" } })).status).toBe(403);
  expect((await call("POST", path, { body: { ...body, code: "b".repeat(32) } })).status).toBe(403);
  expect((await call("POST", "/api/invites/zerup-admin:" + code + "/accept", { body: {} })).status).toBe(404);
  expect((await call("GET", "/api/me", { cookie })).status).toBe(200);
  const results = await Promise.all([call("POST", path, { body }), call("POST", path, { body })]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 403]);
  expect((await call("POST", path, { body })).status).toBe(403);
  expect((await call("GET", "/api/me", { cookie })).status).toBe(401);
  expect((await call("POST", "/api/auth/login", { body: OWNER })).status).toBe(401);
  const login = await call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: body.password } });
  expect(login.body.user).toMatchObject({ id, isOwner: true });
  const change = (next: string) => call("POST", "/api/me/password", {
    cookie: login.cookie, body: { current: body.password, next, pin: true },
  });
  expect((await change("00000a")).status).toBe(400);
  expect((await change("002351")).status).toBe(200);
  expect((await call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: "002351" } })).status).toBe(200);
  // O banco de teste é compartilhado entre os casos deste arquivo.
  expect((await call("POST", "/api/me/password", {
    cookie: login.cookie, body: { current: "002351", next: OWNER.password },
  })).status).toBe(200);
});

it("aplica o mesmo limite ao conferir o PIN no login e na troca", async () => {
  const cookie = await ownerCookie();
  for (let i = 0; i < 5; i++) {
    const res = await call("POST", "/api/me/password", { cookie, body: { current: "523946", next: "017260", pin: true } });
    expect(res.status).toBe(403);
  }
  expect((await call("POST", "/api/auth/login", { body: OWNER })).status).toBe(423);
  expect((await call("POST", "/api/me/password", { cookie, body: { current: OWNER.password, next: "074351", pin: true } })).status).toBe(423);
  await db().prepare("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE is_owner = 1").run();
});

it("limpa toda a base de testes mantendo apenas o administrador", async () => {
  const cookie = await ownerCookie();
  const me = (await call("GET", "/api/me", { cookie })).body.user;
  expect((await call("PUT", "/api/me/pix", { cookie, body: { type: "E-mail", key: "admin@zerup.test", city: "SAO PAULO" } })).status).toBe(200);

  const amigo = await addAndJoin(cookie, { name: "Amigo Teste", phone: "11997770001" });
  const r2FotoAmigo = "avatars/" + amigo.id + "/foto-teste.jpg";
  await env.RECEIPTS.put(r2FotoAmigo, new Uint8Array([1, 2, 3]));
  await db().prepare("UPDATE users SET avatar_key = ? WHERE id = ?").bind("foto-teste", amigo.id).run();

  const aberto = (await call("POST", "/api/groups", { cookie, body: { name: "Viagem Aberta", groupType: "trip", memberIds: [amigo.id] } })).body.group.id;
  const encerrado = (await call("POST", "/api/groups", { cookie, body: { name: "Viagem Encerrada", groupType: "trip", memberIds: [amigo.id] } })).body.group.id;
  const excluido = (await call("POST", "/api/groups", { cookie, body: { name: "Grupo Excluido", groupType: "other", memberIds: [] } })).body.group.id;
  await call("DELETE", "/api/groups/" + excluido, { cookie });

  const desp = (await call("POST", "/api/expenses", {
    cookie,
    body: {
      guid: "guid-admin-reset-1",
      groupId: aberto,
      description: "Jantar",
      costMinor: 10000,
      currencyCode: "BRL",
      date: "2026-12-10",
      paid: { [me.id]: 10000 },
      split: { type: "equal", userIds: [me.id, amigo.id] },
    },
  })).body.expense.id;
  await call("POST", "/api/expenses/" + desp + "/comments", { cookie, body: { body: "Teste" } });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  await exports.default.fetch(new Request(ORIGIN + "/api/expenses/" + desp + "/receipt", {
    method: "PUT",
    headers: { cookie, origin: ORIGIN, "content-type": "image/png" },
    body: png,
  }));
  const receiptRow = await db().prepare("SELECT receipt_key FROM expenses WHERE id = ?").bind(desp).first<{ receipt_key: string }>();
  expect(receiptRow?.receipt_key).toBeTruthy();

  await call("POST", "/api/groups/" + encerrado + "/close", { cookie, body: {} });
  await call("POST", "/api/friends/" + amigo.id + "/remind", { cookie });

  expect((await call("POST", "/api/admin/reset-test-data", { cookie: amigo.cookie, body: { confirm: "LIMPAR" } })).status).toBe(403);
  expect((await call("POST", "/api/admin/reset-test-data", { cookie, body: { confirm: "NAO" } })).status).toBe(400);

  const reset = await call("POST", "/api/admin/reset-test-data", { cookie, body: { confirm: "LIMPAR" } });
  expect(reset.status).toBe(200);
  expect(reset.body).toEqual({ ok: true });

  const meAfter = await call("GET", "/api/me", { cookie });
  expect(meAfter.status).toBe(200);
  expect(meAfter.body.user).toMatchObject({ id: me.id, isOwner: true });
  expect((await call("GET", "/api/me/pix", { cookie })).body).toMatchObject({ key: "admin@zerup.test" });

  expect((await call("GET", "/api/me", { cookie: amigo.cookie })).status).toBe(401);
  expect((await call("GET", "/api/groups", { cookie })).body).toEqual({ groups: [], deleted: [], observing: [] });
  expect((await call("GET", "/api/balances", { cookie })).body).toEqual({ friends: [], totals: [] });
  expect((await call("GET", "/api/people", { cookie })).body).toEqual({ people: [] });
  expect((await call("GET", "/api/activity", { cookie })).body).toEqual({ items: [], unread: 0 });
  expect(await env.RECEIPTS.head(receiptRow!.receipt_key)).toBeNull();
  expect(await env.RECEIPTS.head(r2FotoAmigo)).toBeNull();
});
