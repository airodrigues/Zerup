import { describe, expect, it } from "vitest";
import { call, db, register } from "./helpers";

const tokenOf = (url: string) => url.split("/").pop()!;

/** Ana cria o churrasco com o contato João e uma despesa. O João real tem conta própria e pede entrada pelo link geral. */
async function barbecue() {
  const ana = await register("Ana");
  const joao = await register("João Silva");
  const contact = (await call("POST", "/api/people", { cookie: ana.cookie, body: { name: "João" } })).body.person.id as string;
  const id = (await call("POST", "/api/groups", { cookie: ana.cookie, body: { name: "Churrasco", memberIds: [contact] } })).body.group.id as string;
  const path = "/api/groups/" + id;
  const get = async (cookie = ana.cookie) => (await call("GET", path, { cookie })).body.group;
  const spend = (other: string, cookie = ana.cookie) => call("POST", "/api/expenses", { cookie, body: {
    guid: crypto.randomUUID(), groupId: id, description: "Carne", costMinor: 10000, currencyCode: "BRL", date: "2026-12-26",
    paid: { [ana.id]: 10000 }, split: { type: "equal", userIds: [ana.id, other] },
  } });
  expect((await spend(contact)).status).toBe(200);
  const code = (await call("POST", path + "/invite-link", { cookie: ana.cookie })).body.group.inviteCode as string;
  const ask = (cookie = joao.cookie) => call("POST", "/api/group-invites/" + code + "/join", { cookie });
  const invite = async () => tokenOf((await call("POST", path + "/personal-invites", { cookie: ana.cookie, body: { personId: contact } })).body.url);
  const approve = async (participant?: string | null) => {
    const [request] = (await get()).requests;
    return call("POST", path + "/requests/" + request.id, { cookie: ana.cookie, body: { approve: true, participant } });
  };
  const members = async () => (await get()).members.map((m: any) => m.id).sort();
  return { ana, joao, contact, id, path, get, spend, ask, invite, approve, members };
}

describe("aprovar quem já está no grupo como contato", () => {
  it("a conta assume o lugar, as despesas, a divisão padrão e o convite pendente do contato", async () => {
    const s = await barbecue();
    const split = { type: "equal", userIds: [s.ana.id, s.contact] };
    const { version } = await s.get();
    expect((await call("PATCH", s.path, { cookie: s.ana.cookie, body: { defaultSplit: split, version } })).status).toBe(200);
    const token = await s.invite();
    expect((await s.get()).pendingInviteIds).toEqual([s.contact]);
    expect((await s.ask()).status).toBe(202);

    expect((await s.approve(s.contact)).status).toBe(200);

    const group = await s.get(s.joao.cookie);
    expect(await s.members()).toEqual([s.ana.id, s.joao.id].sort());
    expect(group.myBalances).toEqual([{ currency: "BRL", amountMinor: -5000 }]);
    expect(group.defaultSplit).toEqual({ type: "equal", userIds: [s.ana.id, s.joao.id] });
    expect(group.former).toEqual([]);
    expect(await s.get()).toMatchObject({ requests: [], pendingInviteIds: [] });
    const row = await db().prepare("SELECT split_input FROM expenses WHERE group_id = ?").bind(s.id).first<{ split_input: string }>();
    expect(row!.split_input).toContain(s.joao.id);
    expect(row!.split_input).not.toContain(s.contact);
    // o convite pessoal antigo não abre mais nada
    expect((await call("GET", "/api/invites/" + token)).status).toBe(410);
    const status = await db().prepare("SELECT registration_status s FROM users WHERE id = ?").bind(s.contact).first<{ s: string }>();
    expect(status!.s).toBe("dummy");
  });

  it("sem indicar ninguém, entra como pessoa nova e nada muda de dono", async () => {
    const s = await barbecue();
    const token = await s.invite();
    await s.ask();
    expect((await s.approve()).status).toBe(200);
    expect(await s.members()).toEqual([s.ana.id, s.joao.id, s.contact].sort());
    expect((await s.get(s.joao.cookie)).myBalances).toEqual([]);
    expect((await call("GET", "/api/invites/" + token)).status).toBe(200);
  });

  it("não entrega o lugar de quem tem conta, inclusive se o contato entrou antes da aprovação", async () => {
    const s = await barbecue();
    const token = await s.invite();
    await s.ask();
    expect((await s.approve(s.ana.id)).status).toBe(409);
    expect((await call("POST", "/api/invites/" + token + "/accept", { body: {} })).status).toBe(200);
    expect((await s.approve(s.contact)).status).toBe(409);
    expect(await s.members()).toEqual([s.ana.id, s.contact].sort());
    // o pedido continua lá para ser aprovado como pessoa nova
    expect((await s.get()).requests).toHaveLength(1);
    expect((await s.approve(null)).status).toBe(200);
  });

  it("recusa um contato que não está neste grupo", async () => {
    const s = await barbecue();
    const other = (await call("POST", "/api/people", { cookie: s.ana.cookie, body: { name: "Caio" } })).body.person.id;
    await s.ask();
    expect((await s.approve(other)).status).toBe(409);
    expect(await s.members()).toEqual([s.ana.id, s.contact].sort());
  });

  it("quem já teve despesas no grupo não recebe também as do contato", async () => {
    const s = await barbecue();
    await s.ask();
    await s.approve();
    expect((await s.spend(s.joao.id)).status).toBe(200);
    expect((await call("DELETE", s.path + "/members/" + s.joao.id, { cookie: s.joao.cookie })).status).toBe(200);
    await s.ask();
    expect((await s.approve(s.contact)).status).toBe(409);
    expect(await s.members()).toEqual([s.ana.id, s.contact].sort());
  });

  it("dois pedidos para o mesmo lugar: só um assume", async () => {
    const s = await barbecue();
    const bia = await register("Bia");
    await s.ask();
    await s.ask(bia.cookie);
    const { requests } = await s.get();
    expect(requests).toHaveLength(2);
    const seen = await Promise.all(requests.map((r: any) =>
      call("POST", s.path + "/requests/" + r.id, { cookie: s.ana.cookie, body: { approve: true, participant: s.contact } })));
    expect(seen.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await s.members()).toHaveLength(2);
  });
});
