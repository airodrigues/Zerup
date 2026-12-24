import { describe, expect, it } from "vitest";
import { call, db, PASSWORD, register } from "./helpers";

type Person = { id: string; cookie: string };
const DATE = "2026-12-20";
const KEY = { type: "E-mail", key: "ana@example.org", city: "Recife" };

async function group(owner: Person, name: string, others: Person[] = []) {
  const path = "/api/groups";
  const { id } = (await call("POST", path, { cookie: owner.cookie, body: { name, groupType: "trip", memberIds: [] } })).body.group;
  const { inviteCode } = (await call("POST", path + "/" + id + "/invite-link?auto=1", { cookie: owner.cookie })).body.group;
  for (const p of others) expect((await call("POST", "/api/group-invites/" + inviteCode + "/join", { cookie: p.cookie })).status).toBe(200);
  return id as string;
}
const contact = async (owner: Person, name: string, phone?: string) =>
  (await call("POST", "/api/people", { cookie: owner.cookie, body: { name, phone } })).body.person.id as string;
const spend = async (payer: Person, ids: string[], groupId: string | null, costMinor = 6000) => {
  const res = await call("POST", "/api/expenses", { cookie: payer.cookie, body: {
    guid: crypto.randomUUID(), groupId, description: "Hotel", costMinor, currencyCode: "BRL", date: DATE,
    paid: { [payer.id]: costMinor }, split: { type: "equal", userIds: ids },
  } });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};

describe("Pix durante a viagem", () => {
  const pix = (p: Person, other: Person, groupId: string | null, amountMinor: number, receiving = false) =>
    call("POST", "/api/payments/pix", { cookie: p.cookie, body: { otherId: other.id, groupId, amountMinor, receiving } });
  const save = (p: Person, extra: object = {}) => call("PUT", "/api/me/pix", { cookie: p.cookie, body: { ...KEY, ...extra } });

  it("com o grupo aberto, só aparece se quem recebe permitiu", async () => {
    const [ana, bia, caio] = [await register("Ana"), await register("Bia"), await register("Caio")];
    const id = await group(ana, "Recife", [bia, caio]);
    await spend(ana, [ana.id, bia.id], id);
    await save(ana);
    expect((await pix(bia, ana, id, 3000)).body).toEqual({ onlyClosed: true });
    expect((await pix(ana, bia, id, 3000, true)).body.key).toBe(KEY.key);
    await save(ana, { anytime: true });
    expect((await pix(bia, ana, id, 3000)).body).toMatchObject({ key: KEY.key, code: expect.stringContaining("540530.00") });
    // sem dívida, com outro valor ou no sentido contrário, a chave não sai
    expect((await pix(caio, ana, id, 3000)).status).toBe(409);
    expect((await pix(bia, ana, id, 100)).status).toBe(409);
    expect((await pix(bia, ana, id, 3000, true)).status).toBe(409);
  });

  it("vale para o que se deve fora de grupo e depois de sair do grupo", async () => {
    const [ana, bia] = [await register("Ana"), await register("Bia")];
    const id = await group(ana, "Natal", [bia]);
    await save(ana, { anytime: true });
    await spend(ana, [ana.id, bia.id], id);
    await call("DELETE", "/api/groups/" + id + "/members/" + bia.id, { cookie: bia.cookie });
    expect((await pix(bia, ana, id, 3000)).body.key).toBe(KEY.key);

    const guest = await contact(ana, "Bia");
    const url = (await call("POST", "/api/people/" + guest + "/invite", { cookie: ana.cookie })).body.url;
    await call("POST", "/api/invites/" + url.split("/").pop() + "/accept", { cookie: bia.cookie, body: {} });
    await spend(ana, [ana.id, bia.id], null, 5000);
    expect((await pix(bia, ana, null, 2500)).body.key).toBe(KEY.key);
  });
});

describe("arquivar grupo", () => {
  it("tira o grupo só da lista de quem arquivou e não mexe no saldo", async () => {
    const [ana, bia, caio] = [await register("Ana"), await register("Bia"), await register("Caio")];
    const id = await group(ana, "Olinda", [bia]);
    await spend(ana, [ana.id, bia.id], id);
    const archive = (p: Person, archived: boolean) => call("PUT", "/api/groups/" + id + "/archive", { cookie: p.cookie, body: { archived } });
    const listed = async (p: Person) => (await call("GET", "/api/groups", { cookie: p.cookie })).body.groups.find((g: any) => g.id === id).archived;
    expect(await listed(bia)).toBe(false);
    expect((await archive(bia, true)).status).toBe(200);
    expect(await listed(bia)).toBe(true);
    expect(await listed(ana)).toBe(false);
    expect((await call("GET", "/api/groups/" + id, { cookie: bia.cookie })).body.group.archived).toBe(true);
    expect((await call("GET", "/api/balances", { cookie: bia.cookie })).body.totals).toEqual([{ currency: "BRL", amountMinor: -3000 }]);
    expect((await archive(caio, true)).status).toBe(404);
    await archive(bia, false);
    expect(await listed(bia)).toBe(false);
  });
});

describe("excluir a conta", () => {
  const plan = async (p: Person) => (await call("GET", "/api/privacy/erase", { cookie: p.cookie })).body;
  const erase = (p: Person) => call("POST", "/api/privacy/erase", { cookie: p.cookie, body: { password: PASSWORD, confirm: "ZERUP" } });

  it("grupos e saldos só com contatos sem conta não prendem a pessoa", async () => {
    const ana = await register("Ana");
    const rosa = await contact(ana, "Tia Rosa", "11987651001");
    const id = await group(ana, "Só eu");
    await call("POST", "/api/groups/" + id + "/members", { cookie: ana.cookie, body: { personId: rosa } });
    await spend(ana, [ana.id, rosa], id);
    await spend(ana, [ana.id, rosa], null);
    expect(await plan(ana)).toEqual({ transfer: [], remove: ["Só eu"], balances: false, reports: false });
    expect((await erase(ana)).status).toBe(200);
    expect(await db().prepare("SELECT name, phone FROM users WHERE id = ?").bind(rosa).first()).toEqual({ name: "Contato", phone: null });
    expect((await db().prepare("SELECT deleted_at FROM groups WHERE id = ?").bind(id).first<any>()).deleted_at).toBeTruthy();
  });

  it("grupo com outra conta precisa de um novo responsável", async () => {
    const [ana, bia] = [await register("Ana"), await register("Bia")];
    const id = await group(ana, "Paraty", [bia]);
    const leo = await contact(ana, "Léo", "11987651002");
    await call("POST", "/api/groups/" + id + "/members", { cookie: ana.cookie, body: { personId: leo } });
    expect(await plan(ana)).toMatchObject({ transfer: [{ id, name: "Paraty" }], remove: [] });
    expect((await erase(ana)).status).toBe(409);
    await call("POST", "/api/groups/" + id + "/transfer", { cookie: ana.cookie, body: { userId: bia.id } });
    expect((await erase(ana)).status).toBe(200);
    // quem fica no grupo continua reconhecendo o participante, sem o celular dele
    expect(await db().prepare("SELECT name, phone FROM users WHERE id = ?").bind(leo).first()).toEqual({ name: "Léo", phone: null });
    expect((await call("GET", "/api/groups/" + id, { cookie: bia.cookie })).status).toBe(200);
  });

  it("dívida com outra conta ainda precisa ser resolvida, mesmo de quem saiu", async () => {
    const [ana, bia] = [await register("Ana"), await register("Bia")];
    const id = await group(ana, "Maceió", [bia]);
    await spend(ana, [ana.id, bia.id], id);
    await call("DELETE", "/api/groups/" + id + "/members/" + bia.id, { cookie: bia.cookie });
    expect(await plan(ana)).toMatchObject({ transfer: [], balances: true });
    expect((await erase(ana)).status).toBe(409);
  });

  it("não apaga um grupo em que outra conta que saiu ainda tem saldo com um contato", async () => {
    const [ana, bia] = [await register("Ana"), await register("Bia")];
    const id = await group(ana, "Búzios", [bia]);
    const leo = await contact(ana, "Léo");
    await call("POST", "/api/groups/" + id + "/members", { cookie: ana.cookie, body: { personId: leo } });
    await spend(bia, [bia.id, leo], id);
    await call("DELETE", "/api/groups/" + id + "/members/" + bia.id, { cookie: bia.cookie });
    expect(await plan(ana)).toMatchObject({ balances: true });
    expect((await erase(ana)).status).toBe(409);
  });
});

it("a página de alguém conhecido só pelo grupo sabe que não há amizade", async () => {
  const [ana, bia] = [await register("Ana"), await register("Bia")];
  const id = await group(ana, "Trindade", [bia]);
  await spend(ana, [ana.id, bia.id], id);
  const friend = async (other: string) => (await call("GET", "/api/friends/" + other, { cookie: ana.cookie })).body.friend;
  expect(await friend(bia.id)).toBe(false);
  expect(await friend(await contact(ana, "Léo"))).toBe(true);
});

it("todos do grupo veem quem paga a quem, inclusive quem já saiu", async () => {
  const [ana, bia, caio] = [await register("Ana"), await register("Bia"), await register("Caio")];
  const id = await group(ana, "Maresias", [bia, caio]);
  await spend(ana, [ana.id, bia.id], id);
  const seen = async (p: Person) => (await call("GET", "/api/groups/" + id, { cookie: p.cookie })).body.group;
  const transfer = { from: bia.id, to: ana.id, amount: 3000, currency: "BRL" };
  const byCaio = await seen(caio);
  expect(byCaio.transfers).toEqual([transfer]);
  // a aba Acertos continua só com o que cabe à pessoa resolver
  expect(byCaio.debts).toEqual([]);
  expect(byCaio.former).toEqual([]);

  await call("DELETE", "/api/groups/" + id + "/members/" + bia.id, { cookie: bia.cookie });
  const after = await seen(ana);
  expect(after.members.map((m: any) => m.id)).not.toContain(bia.id);
  expect(after.debts).toEqual([transfer]);
  expect(after.former).toMatchObject([{ id: bia.id, name: "Bia", balances: [{ currency: "BRL", amountMinor: -3000 }] }]);
});
