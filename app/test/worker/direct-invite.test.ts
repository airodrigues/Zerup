import { describe, expect, it } from "vitest";
import { addAndJoin, call, register, saveAccess } from "./helpers";

type Person = { id: string; cookie: string };
const tokenOf = (url: string) => url.split("/").pop()!;
const info = (token: string) => call("GET", "/api/invites/" + token);
const accept = (token: string, cookie?: string) => call("POST", "/api/invites/" + token + "/accept", { cookie, body: {} });
const contact = async (owner: Person, name: string) =>
  (await call("POST", "/api/people", { cookie: owner.cookie, body: { name } })).body.person.id as string;
const invite = (owner: Person, id: string) => call("POST", "/api/people/" + id + "/invite", { cookie: owner.cookie });
const group = async (owner: Person, name: string, memberIds: string[]) =>
  (await call("POST", "/api/groups", { cookie: owner.cookie, body: { name, groupType: "trip", memberIds } })).body.group.id as string;
const groupInvite = (owner: Person, groupId: string, personId: string) =>
  call("POST", "/api/groups/" + groupId + "/personal-invites", { cookie: owner.cookie, body: { personId } });
const spend = (owner: Person, groupId: string | null, other: string, costMinor: number) =>
  call("POST", "/api/expenses", { cookie: owner.cookie, body: {
    guid: crypto.randomUUID(), groupId, description: "Mercado", costMinor, currencyCode: "BRL", date: "2026-12-24",
    paid: { [owner.id]: costMinor }, split: { type: "equal", userIds: [owner.id, other] },
  } });

describe("convite pessoal entra direto", () => {
  it("um toque abre a conta com as despesas já lançadas, sem e-mail nem PIN", async () => {
    const ana = await register("Ana");
    const id = await contact(ana, "Joana");
    await spend(ana, null, id, 6000);
    const token = tokenOf((await invite(ana, id)).body.url);
    expect((await info(token)).body).toMatchObject({ name: "Joana", direct: true });
    // a prévia do WhatsApp abre a página sozinha e não gasta o convite
    expect((await info(token)).status).toBe(200);

    const entered = await accept(token);
    expect(entered.status).toBe(200);
    expect(entered.body.user).toMatchObject({ id, name: "Joana", phone: null, hasPassword: false });
    const { friends } = (await call("GET", "/api/balances", { cookie: entered.cookie })).body;
    expect(friends[0]).toMatchObject({ person: { id: ana.id }, balances: [{ currency: "BRL", amountMinor: -3000 }] });
    expect((await accept(token)).status).toBe(410);
  });

  it("dois toques ao mesmo tempo abrem uma sessão só", async () => {
    const ana = await register("Ana");
    const token = tokenOf((await invite(ana, await contact(ana, "Joana"))).body.url);
    const seen = await Promise.all([accept(token), accept(token)]);
    expect(seen.map((r) => r.status).sort()).toEqual([200, 410]);
  });

  it("o convite de grupo entra sem aprovação e leva aos outros grupos de quem convidou", async () => {
    const ana = await register("Ana");
    const id = await contact(ana, "Joana");
    const trip = await group(ana, "Maresias", [id]);
    const home = await group(ana, "Casa", [id]);
    await spend(ana, trip, id, 10000);
    const entered = await accept(tokenOf((await groupInvite(ana, trip, id)).body.url));
    expect(entered).toMatchObject({ status: 200, body: { groupId: trip, user: { id } } });
    const mine = (await call("GET", "/api/groups", { cookie: entered.cookie })).body.groups;
    expect(mine.map((g: any) => g.id).sort()).toEqual([trip, home].sort());
    expect((await call("GET", "/api/groups/" + trip, { cookie: entered.cookie })).body.group.myBalances)
      .toEqual([{ currency: "BRL", amountMinor: -5000 }]);
    expect((await call("GET", "/api/groups/" + trip, { cookie: ana.cookie })).body.group).toMatchObject({ requests: [], pendingInviteIds: [] });
    const notes = (await call("GET", "/api/activity", { cookie: ana.cookie })).body.items;
    expect(notes.some((n: any) => n.kind === "invite_accepted" && n.actor.id === id)).toBe(true);
  });

  it("não abre um grupo que quem convidou já não vê", async () => {
    const ana = await register("Ana");
    const bia = await addAndJoin(ana.cookie, { name: "Bia", phone: "119" + String(Math.random()).slice(2, 10).padEnd(8, "1") });
    const id = await contact(ana, "Joana");
    const old = await group(ana, "Antigo", [id, bia.id]);
    await call("POST", "/api/groups/" + old + "/transfer", { cookie: ana.cookie, body: { userId: bia.id } });
    // quem assumiu o grupo não abre a conta do contato de outra pessoa
    const byBia = tokenOf((await groupInvite(bia, old, id)).body.url);
    expect((await info(byBia)).body.direct).toBe(false);
    expect((await call("DELETE", "/api/groups/" + old + "/members/" + ana.id, { cookie: ana.cookie })).status).toBe(200);
    const trip = await group(ana, "Maresias", [id]);
    const token = tokenOf((await groupInvite(ana, trip, id)).body.url);
    expect((await info(token)).body.direct).toBe(false);
    expect((await accept(token)).status).toBe(403);
    // com uma conta própria, a pessoa assume só a participação daquele grupo
    const joana = await register("Joana");
    expect((await accept(token, joana.cookie)).status).toBe(200);
    expect((await call("GET", "/api/groups/" + trip, { cookie: joana.cookie })).status).toBe(200);
    expect((await call("GET", "/api/groups/" + old, { cookie: joana.cookie })).status).toBe(404);
  });
});

describe("quem entrou só pelo link", () => {
  async function entered() {
    const ana = await register("Ana");
    const id = await contact(ana, "Joana");
    const { cookie } = await accept(tokenOf((await invite(ana, id)).body.url));
    return { ana, joana: { id, cookie: cookie! } };
  }

  it("recebe um novo link de quem convidou e o aparelho antigo sai", async () => {
    const { ana, joana } = await entered();
    expect((await call("GET", "/api/friends/" + joana.id, { cookie: ana.cookie })).body.reopen).toBe(true);
    const again = await invite(ana, joana.id);
    expect(again).toMatchObject({ status: 200, body: { kind: "reset" } });
    const token = tokenOf(again.body.url);
    expect((await info(token)).body).toMatchObject({ kind: "reset", direct: true });
    const back = await accept(token);
    expect(back).toMatchObject({ status: 200, body: { user: { id: joana.id } } });
    expect((await call("GET", "/api/me", { cookie: joana.cookie })).status).toBe(401);
    expect((await call("GET", "/api/me", { cookie: back.cookie })).status).toBe(200);
  });

  it("salva e-mail e PIN juntos, e aí ninguém mais reabre a conta por ela", async () => {
    const { ana, joana } = await entered();
    const pending = tokenOf((await invite(ana, joana.id)).body.url);
    const email = await saveAccess(joana.cookie, "6302");
    expect((await call("POST", "/api/auth/login", { body: { phone: email, password: "6302" } })).status).toBe(200);
    expect((await accept(pending)).status).toBe(410);
    expect((await invite(ana, joana.id)).status).toBe(403);
    expect((await call("GET", "/api/friends/" + joana.id, { cookie: ana.cookie })).body.reopen).toBe(false);
  });

  it("depois de usar o Zerup com outras pessoas, quem convidou não reabre a conta", async () => {
    const { ana, joana } = await entered();
    const pending = tokenOf((await invite(ana, joana.id)).body.url);
    await group(joana, "Família", []);
    expect((await accept(pending)).status).toBe(410);
    expect((await invite(ana, joana.id)).status).toBe(403);
  });

  it("só quem cadastrou a pessoa reabre a conta", async () => {
    const { ana, joana } = await entered();
    const bia = await register("Bia");
    expect((await invite(bia, joana.id)).status).toBe(404);
    expect((await call("GET", "/api/me", { cookie: ana.cookie })).status).toBe(200);
  });
});

it("vincular o e-mail não troca o PIN de quem já tem um", async () => {
  const ana = await register("Ana");
  const id = await contact(ana, "Joana");
  const { cookie } = await accept(tokenOf((await invite(ana, id)).body.url));
  expect((await call("POST", "/api/me/password", { cookie, body: { next: "7391" } })).status).toBe(200);
  const email = await saveAccess(cookie!, "6302");
  expect((await call("POST", "/api/auth/login", { body: { phone: email, password: "6302" } })).status).toBe(401);
  expect((await call("POST", "/api/auth/login", { body: { phone: email, password: "7391" } })).status).toBe(200);
});
