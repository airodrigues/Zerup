import { expect, it } from "vitest";
import { addAndJoin, call, ownerCookie } from "./helpers";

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
