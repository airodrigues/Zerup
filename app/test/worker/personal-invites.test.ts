import { expect, it } from "vitest";
import { addAndJoin, call, emailTicket, ownerCookie, ORIGIN } from "./helpers";

async function trip() {
  const cookie = await ownerCookie();
  const { body } = await call("POST", "/api/groups", { cookie, body: { name: "Recife", groupType: "trip", memberIds: [] } });
  const id = body.group.id;
  const path = "/api/groups/" + id;
  const issue = (data: object, session = cookie) => call("POST", path + "/personal-invites", { cookie: session, body: data });
  return { cookie, path, issue, id };
}

const lookup = (url: string) => "/api/invites/" + url.split("/").pop();

it("vinculação aprovada preserva uma despesa lançada antes do primeiro acesso", async () => {
  const { cookie, path, issue, id } = await trip();
  const link = await issue({ name: "Ricardo", phone: "(81) 99999-1001" });
  expect(link.status).toBe(200);
  const guest = link.body.person.id;
  const wa = new URL(link.body.whatsappUrl);
  expect(wa.pathname).toBe("/5581999991001");
  expect(wa.searchParams.get("text")).toContain("Recife");
  expect(wa.searchParams.get("text")).toContain(link.body.url);
  const endpoint = lookup(link.body.url);
  const group = (await call("GET", path, { cookie })).body.group;
  expect(group.pendingInviteIds).toEqual([guest]);
  expect(group.memberCount).toBe(2);
  const host = (await call("GET", "/api/me", { cookie })).body.user.id;
  const expense = await call("POST", "/api/expenses", { cookie, body: {
    guid: crypto.randomUUID(), groupId: id, description: "Mercado", costMinor: 16000, currencyCode: "BRL",
    date: "2026-12-12", paid: { [host]: 16000 }, split: { type: "equal", userIds: [host, guest] },
  } });
  expect(expense.status).toBe(200);
  expect((await call("GET", endpoint)).body).toMatchObject({ groupName: "Recife", trip: true, name: "Ricardo" });
  expect((await call("GET", endpoint)).status).toBe(200);
  expect((await call("POST", endpoint + "/accept", { cookie, body: {} })).status).toBe(409);
  const accepted = await call("POST", endpoint + "/accept", { body: { ...await emailTicket(), name: "Ricardo", password: "segredo-longo-1" } });
  expect(accepted.status).toBe(202);
  expect(accepted.body.user.phone).toBeNull();
  expect((await call("GET",path,{cookie:accepted.cookie})).status).toBe(404);
  const request = (await call("GET",path,{cookie})).body.group.requests[0];
  expect(request.participant).toBe(guest);
  expect((await call("POST",path+"/requests/"+request.id,{cookie,body:{approve:true}})).status).toBe(200);
  const after = (await call("GET", path, { cookie: accepted.cookie })).body.group;
  expect(after.pendingInviteIds).toEqual([]);
  expect(after.myBalances).toEqual([{ currency: "BRL", amountMinor: -8000 }]);
  expect((await call("POST", endpoint + "/accept", { body: {} })).status).toBe(410);
});

it("troca e cancela o link sem tirar a pessoa da viagem", async () => {
  const { cookie, path, issue } = await trip();
  const a = await issue({ name: "Bia", phone: "81999991002" });
  const personId = a.body.person.id;
  const b = await issue({ personId });
  expect((await call("GET", lookup(a.body.url))).status).toBe(410);
  expect((await call("GET", lookup(b.body.url))).status).toBe(200);
  expect((await call("DELETE", path + "/personal-invites/" + personId, { cookie })).status).toBe(200);
  expect((await call("POST", lookup(b.body.url) + "/accept", { body: {} })).status).toBe(410);
  const group = (await call("GET", path, { cookie })).body.group;
  expect(group.memberCount).toBe(2);
  expect(group.pendingInviteIds).toEqual([]);
  const next = await issue({ personId });
  await call("DELETE", path + "/members/" + personId, { cookie });
  expect((await call("GET", lookup(next.body.url))).status).toBe(410);
});

it("uma conta ativa recebe apenas o endereço do grupo e não é duplicada", async () => {
  const { cookie, issue, path, id } = await trip();
  const friend = await addAndJoin(cookie, { name: "Ana", phone: "81999991003" });
  const link = await issue({ name: "Aninha", phone: "(81) 99999-1003" });
  expect(link.body).toMatchObject({ kind: "member", url: ORIGIN + "/grupos/" + id, person: { id: friend.id, name: "Ana" } });
  await issue({ personId: friend.id });
  expect((await call("GET", path, { cookie: friend.cookie })).body.group.memberCount).toBe(2);
  expect((await call("POST", "/api/people/" + friend.id + "/invite", { cookie })).status).toBe(403);
});

it("recusa não membros, emitentes sem permissão e grupos excluídos", async () => {
  const { cookie, issue, path } = await trip();
  const other = await addAndJoin(cookie, { name: "João", phone: "81999991004" });
  const link = await issue({ name: "Lu", phone: "81999991005" });
  const personId = link.body.person.id;
  expect((await issue({ personId }, other.cookie)).status).toBe(404);
  await issue({ personId: other.id });
  expect((await issue({ personId }, other.cookie)).status).toBe(403);
  expect((await call("DELETE", path + "/personal-invites/" + personId, { cookie: other.cookie })).status).toBe(403);
  expect((await issue({ name: "Nome", phone: " " })).status).toBe(400);
  await call("DELETE", path, { cookie });
  await call("POST", path + "/restore", { cookie });
  expect((await call("GET", lookup(link.body.url))).status).toBe(410);
});
