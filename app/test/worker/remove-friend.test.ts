import { expect, it } from "vitest";
import { addAndJoin, call, db, ownerCookie, register } from "./helpers";

async function createGroup(cookie: string, name: string) {
  const res = await call("POST", "/api/groups", { cookie, body: { name, groupType: "trip", memberIds: [] } });
  return res.body.group.id as string;
}

async function listed(cookie: string, id: string) {
  const people = await call("GET", "/api/people", { cookie });
  const balances = await call("GET", "/api/balances", { cookie });
  return [
    people.body.people.some((p: { id: string }) => p.id === id),
    balances.body.friends.some((p: { person: { id: string } }) => p.person.id === id),
  ];
}

it("remove um convidado só dos grupos escolhidos e revoga o convite", async () => {
  const cookie = await ownerCookie();
  const groupId = await createGroup(cookie, "Churrasco");
  const keep = await createGroup(cookie, "Viagem");
  const invite = await call("POST", "/api/groups/" + groupId + "/personal-invites", {
    cookie, body: { name: "Exemplo", phone: "11999994120" },
  });
  const id = invite.body.person.id;
  const path = "/api/friends/" + id;
  await call("POST", "/api/groups/" + keep + "/members", { cookie, body: { personId: id } });
  const detail = await call("GET", path, { cookie });
  expect(detail.body.removableGroups).toHaveLength(2);
  const removed = await call("DELETE", path, { cookie, body: { groupIds: [groupId] } });
  expect(removed.status).toBe(200);
  expect(await listed(cookie, id)).toEqual([false, false]);
  expect((await call("GET", "/api/groups/" + groupId, { cookie })).body.group.memberCount).toBe(1);
  expect((await call("GET", "/api/groups/" + keep, { cookie })).body.group.memberCount).toBe(2);
  const token = invite.body.url.split("/").pop();
  expect((await call("POST", "/api/invites/" + token + "/accept", { body: {} })).status).toBe(410);
  expect((await call("GET", path, { cookie })).body.person.registrationStatus).toBe("dummy");
  const added = await call("POST", "/api/people", { cookie, body: { name: "Exemplo", phone: "(11) 99999-4120" } });
  expect(added.body.person.id).toBe(id);
  expect(await listed(cookie, id)).toEqual([true, true]);
});

it("a remoção é pessoal e não exclui conta, grupo ou a lista do outro participante", async () => {
  const cookie = await ownerCookie();
  const ownerId = (await call("GET", "/api/me", { cookie })).body.user.id;
  const friend = await addAndJoin(cookie, { name: "Alex", phone: "11999994121" });
  const groupId = await createGroup(cookie, "Encontro");
  await call("POST", "/api/groups/" + groupId + "/members", { cookie, body: { personId: friend.id } });
  const path = "/api/friends/" + friend.id;
  expect((await call("DELETE", path, { cookie, body: { groupIds: [groupId] } })).status).toBe(409);
  expect((await call("DELETE", path, { cookie })).status).toBe(200);
  expect(await listed(cookie, friend.id)).toEqual([false, false]);
  expect(await listed(friend.cookie, ownerId)).toEqual([true, true]);
  expect((await call("GET", "/api/groups/" + groupId, { cookie: friend.cookie })).body.group.memberCount).toBe(2);
  expect((await call("POST", path + "/restore", { cookie })).status).toBe(200);
  expect(await listed(cookie, friend.id)).toEqual([true, true]);
  expect((await call("DELETE", "/api/friends/" + ownerId, { cookie })).status).toBe(404);
  expect((await call("DELETE", "/api/friends/nao-existe", { cookie })).status).toBe(404);
});

it("preserva dívidas de sinais opostos em dois contextos e mantém o histórico após o acerto", async () => {
  const cookie = await ownerCookie();
  const me = (await call("GET", "/api/me", { cookie })).body.user.id;
  const { id } = (await call("POST", "/api/people", { cookie, body: { name: "Lia" } })).body.person;
  const groupId = await createGroup(cookie, "Férias");
  await call("POST", "/api/groups/" + groupId + "/members", { cookie, body: { personId: id } });
  const path = "/api/friends/" + id;
  for (const payer of [me, id]) {
    const expense = await call("POST", "/api/expenses", { cookie, body: {
      guid: crypto.randomUUID(), description: "Jantar", costMinor: 8000, currencyCode: "BRL", date: "2026-12-12",
      groupId: payer === me ? groupId : null, paid: { [payer]: 8000 }, split: { type: "equal", userIds: [me, id] },
    } });
    expect(expense.status).toBe(200);
  }
  expect((await call("GET", path, { cookie })).body.balances).toEqual([]);
  expect((await call("DELETE", path, { cookie })).status).toBe(409);
  expect(await listed(cookie, id)).toEqual([true, true]);
  await call("POST", "/api/payments/settle-all", { cookie, body: { friendId: id, date: "2026-12-12" } });
  expect((await call("DELETE", path, { cookie, body: { groupIds: [groupId] } })).status).toBe(409);
  expect((await call("DELETE", path, { cookie, body: { groupIds: [] } })).status).toBe(200);
  expect((await call("GET", "/api/expenses?friendId=" + id, { cookie })).body.expenses).toHaveLength(4);
});

async function removedPair(name: string) {
  const a = await register("Dona " + name);
  const b = await addAndJoin(a.cookie, { name, phone: "119" + String(Math.random()).slice(2, 10).padEnd(8, "1") });
  const expense = (payer: string, extra: object = {}) => ({
    guid: crypto.randomUUID(), description: "Jantar", costMinor: 8000, currencyCode: "BRL", date: "2026-12-12",
    paid: { [payer]: 8000 }, split: { type: "equal", userIds: [a.id, b.id] }, ...extra,
  });
  const remove = () => call("DELETE", "/api/friends/" + b.id, { cookie: a.cookie });
  const totals = async () => (await call("GET", "/api/balances", { cookie: a.cookie })).body.totals;
  return { a, b, expense, remove, totals };
}

it("quem foi removido não lança, não inclui em grupo ou mesa e não manda lembrete", async () => {
  const { a, b, expense, remove, totals } = await removedPair("Lia");
  expect((await remove()).status).toBe(200);
  const as = (path: string, body?: object) => call("POST", path, { cookie: b.cookie, body });
  expect((await as("/api/expenses", expense(b.id))).status).toBe(400);
  expect((await as("/api/groups", { name: "Surpresa", memberIds: [a.id] })).status).toBe(400);
  const own = (await as("/api/groups", { name: "Meu", memberIds: [] })).body.group.id;
  expect((await as("/api/groups/" + own + "/members", { personId: a.id })).status).toBe(404);
  expect((await as("/api/live", { title: "Mesa", currencyCode: "BRL", date: "2026-12-12", payerId: b.id, friendIds: [a.id], items: [{ name: "Suco", amountMinor: 900 }] })).status).toBe(400);
  expect((await as("/api/friends/" + a.id + "/remind")).status).toBe(404);
  expect((await as("/api/payments", { guid: crypto.randomUUID(), fromUserId: b.id, toUserId: a.id, amountMinor: 100, currencyCode: "BRL", date: "2026-12-12" })).status).toBe(400);
  expect(await totals()).toEqual([]);
});

it("quem foi removido não altera, exclui, restaura nem comenta uma despesa antiga", async () => {
  const { a, b, expense, remove, totals } = await removedPair("Téo");
  const body = expense(a.id);
  const { id, version } = (await call("POST", "/api/expenses", { cookie: a.cookie, body })).body.expense;
  await call("POST", "/api/payments/settle-all", { cookie: a.cookie, body: { friendId: b.id, date: "2026-12-12" } });
  expect((await remove()).status).toBe(200);
  const url = "/api/expenses/" + id;
  expect((await call("PUT", url, { cookie: b.cookie, body: { ...body, version, costMinor: 90000, paid: { [b.id]: 90000 } } })).status).toBeGreaterThanOrEqual(400);
  expect((await call("DELETE", url, { cookie: b.cookie })).status).toBe(403);
  expect((await call("POST", url + "/comments", { cookie: b.cookie, body: { body: "oi" } })).status).toBe(403);
  expect((await call("PUT", url + "/receipt", { cookie: b.cookie, body: {} })).status).toBe(403);
  expect((await call("DELETE", url + "/receipt", { cookie: b.cookie })).status).toBe(403);
  expect(await totals()).toEqual([]);
  // o histórico continua visível para os dois, e quem removeu mantém o controle
  expect((await call("GET", url, { cookie: b.cookie })).status).toBe(200);
  expect((await call("DELETE", url, { cookie: a.cookie })).status).toBe(200);
  expect((await call("POST", url + "/restore", { cookie: b.cookie })).status).toBe(403);
});

it("a remoção interrompe a repetição entre os dois e desfazer devolve o acesso", async () => {
  const { a, b, expense, remove } = await removedPair("Ravi");
  const { id } = (await call("POST", "/api/expenses", { cookie: b.cookie, body: expense(b.id, { repeatInterval: "monthly" }) })).body.expense;
  await call("POST", "/api/payments/settle-all", { cookie: b.cookie, body: { friendId: a.id, date: "2026-12-12" } });
  expect((await remove()).status).toBe(200);
  expect((await call("GET", "/api/expenses/" + id, { cookie: a.cookie })).body.expense).toMatchObject({ repeatInterval: "never", nextRepeatDate: null });
  await call("POST", "/api/friends/" + b.id + "/restore", { cookie: a.cookie });
  expect((await call("POST", "/api/expenses", { cookie: b.cookie, body: expense(b.id) })).status).toBe(200);
});

it("um saldo aberto por quem removeu ainda pode ser pago", async () => {
  const { a, b, expense, remove } = await removedPair("Noa");
  await remove();
  expect((await call("POST", "/api/expenses", { cookie: a.cookie, body: expense(a.id) })).status).toBe(200);
  const pay = await call("POST", "/api/payments", { cookie: b.cookie, body: { guid: crypto.randomUUID(), fromUserId: b.id, toUserId: a.id, amountMinor: 4000, currencyCode: "BRL", date: "2026-12-12" } });
  expect(pay.status).toBe(202);
});

it("o lembrete pode ser enviado uma vez por dia a cada amigo", async () => {
  const { a, b } = await removedPair("Gil");
  const remind = () => call("POST", "/api/friends/" + b.id + "/remind", { cookie: a.cookie });
  expect((await remind()).status).toBe(200);
  expect((await remind()).status).toBe(423);
  await db().prepare("UPDATE usage_counts SET expires_at = 1 WHERE key LIKE 'remind:%'").run();
  expect((await remind()).status).toBe(200);
});
