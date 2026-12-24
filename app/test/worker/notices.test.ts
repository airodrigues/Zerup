import { describe, expect, it } from "vitest";
import { activityNote } from "../../src/shared/activity-text";
import { addAndJoin, call, register } from "./helpers";

type Person = { id: string; cookie: string };
const feed = async (p: Person) => (await call("GET", "/api/activity", { cookie: p.cookie })).body;
const notices = async (p: Person, kind: string) => (await feed(p)).items.filter((i: any) => i.kind === kind);
const DATE = "2026-12-20";

/** Ana pagou, Bia deve 40,00 num grupo. Bia informa o pagamento. */
async function reported(name: string) {
  const ana = await register("Ana");
  const bia = await addAndJoin(ana.cookie, { name: "Bia", phone: "119" + String(Math.random()).slice(2, 10).padEnd(8, "1") });
  const group = (await call("POST", "/api/groups", { cookie: ana.cookie, body: { name, memberIds: [bia.id] } })).body.group;
  await call("POST", "/api/expenses", { cookie: ana.cookie, body: {
    guid: crypto.randomUUID(), groupId: group.id, description: "Hotel", costMinor: 8000, currencyCode: "BRL", date: DATE,
    paid: { [ana.id]: 8000 }, split: { type: "equal", userIds: [ana.id, bia.id] },
  } });
  const pay = () => call("POST", "/api/payments", { cookie: bia.cookie, body: {
    guid: crypto.randomUUID(), groupId: group.id, fromUserId: bia.id, toUserId: ana.id, amountMinor: 4000, currencyCode: "BRL", date: DATE,
  } });
  const { id } = (await pay()).body;
  const resolve = (p: Person, status: string) => call("POST", "/api/payments/reports/" + id, { cookie: p.cookie, body: { status } });
  return { ana, bia, group, pay, resolve };
}

describe("avisos de pagamento", () => {
  it("quem recebe fica sabendo do pagamento informado", async () => {
    const { ana, bia } = await reported("Recife");
    expect(await notices(ana, "payment_reported")).toMatchObject([
      { actor: { id: bia.id }, read: false, data: { costMinor: 4000, currency: "BRL", groupName: "Recife" } },
    ]);
  });

  it("quem pagou fica sabendo da contestação", async () => {
    const { ana, bia, resolve } = await reported("Natal");
    expect((await resolve(ana, "disputed")).status).toBe(200);
    expect(await notices(bia, "payment_disputed")).toMatchObject([{ actor: { id: ana.id }, read: false, data: { costMinor: 4000 } }]);
  });

  it("depois de respondido, o aviso não continua como novidade", async () => {
    const { ana, resolve } = await reported("Olinda");
    await resolve(ana, "confirmed");
    expect(await notices(ana, "payment_reported")).toMatchObject([{ read: true }]);
  });

  it("um aviso cancelado some, porque não há mais o que confirmar", async () => {
    const { ana, bia, resolve } = await reported("Maceió");
    expect((await resolve(bia, "cancelled")).status).toBe(200);
    expect(await notices(ana, "payment_reported")).toEqual([]);
    expect(await notices(bia, "payment_reported")).toEqual([]);
  });

  it("quem saiu do grupo ainda é avisado do que tem a receber", async () => {
    const { ana, bia, group, resolve, pay } = await reported("Paraty");
    await resolve(bia, "cancelled");
    await call("POST", "/api/groups/" + group.id + "/transfer", { cookie: ana.cookie, body: { userId: bia.id } });
    expect((await call("DELETE", "/api/groups/" + group.id + "/members/" + ana.id, { cookie: ana.cookie })).body.left).toBe(true);
    expect((await pay()).status).toBe(202);
    expect(await notices(ana, "payment_reported")).toHaveLength(1);
  });

  it("informar e cancelar sem parar não vira uma sequência de notificações", async () => {
    const { bia, pay } = await reported("Ouro Preto");
    const cancel = async () => {
      for (const r of (await call("GET", "/api/payments/reports", { cookie: bia.cookie })).body)
        await call("POST", "/api/payments/reports/" + r.id, { cookie: bia.cookie, body: { status: "cancelled" } });
    };
    const seen: number[] = [];
    for (let i = 0; i < 20; i++) {
      await cancel();
      seen.push((await pay()).status);
    }
    expect(seen.slice(0, 19).every((s) => s === 202)).toBe(true);
    expect(seen[19]).toBe(423);
  });
});

describe("avisos de convite", () => {
  const tokenOf = (url: string) => url.split("/").pop()!;
  const contact = async (owner: Person) => {
    const { person } = (await call("POST", "/api/people", { cookie: owner.cookie, body: { name: "Contato" } })).body;
    return tokenOf((await call("POST", "/api/people/" + person.id + "/invite", { cookie: owner.cookie })).body.url);
  };

  it("quem convidou um amigo sabe que ele aceitou, com conta nova ou antiga", async () => {
    const ana = await register("Ana");
    const caio = await register("Caio");
    await call("POST", "/api/invites/" + (await contact(ana)) + "/accept", { cookie: caio.cookie, body: {} });
    await call("POST", "/api/invites/" + (await contact(ana)) + "/accept", { body: {} });
    expect((await notices(ana, "invite_accepted")).map((i: any) => i.actor.name).sort()).toEqual(["Caio", "Contato"]);
  });

  it("o responsável sabe de cada pedido de entrada no grupo, uma vez", async () => {
    const ana = await register("Ana");
    const caio = await register("Caio");
    const duda = await register("Duda");
    const group = (await call("POST", "/api/groups", { cookie: ana.cookie, body: { name: "Trilha", memberIds: [] } })).body.group;
    const { inviteCode } = (await call("POST", "/api/groups/" + group.id + "/invite-link", { cookie: ana.cookie })).body.group;
    for (let i = 0; i < 2; i++) await call("POST", "/api/group-invites/" + inviteCode + "/join", { cookie: caio.cookie });
    for (let i = 0; i < 2; i++) await call("POST", "/api/group-invites/" + inviteCode + "/join", { cookie: duda.cookie });
    const list = await notices(ana, "join_requested");
    expect(list.map((i: any) => i.actor.name).sort()).toEqual(["Caio", "Duda"]);
    expect(list[0]).toMatchObject({ groupId: group.id, data: { groupName: "Trilha" } });
    // quem ainda não entrou não vê nada do grupo
    expect((await feed(caio)).items).toEqual([]);
  });
});

it("a notificação leva a pessoa até onde ela resolve o assunto", () => {
  const base = { actorId: "u1", actorName: "Bia Souza" };
  const data = { costMinor: 4000, currency: "BRL", groupName: "Recife" };
  expect(activityNote({ ...base, kind: "payment_reported", data })).toMatchObject({ title: "Bia informou um pagamento", url: "/grupos" });
  expect(activityNote({ ...base, kind: "payment_reported", data }).body).toMatch(/40,00, Recife\. Confirme se você recebeu\.$/);
  expect(activityNote({ ...base, kind: "payment_disputed", data })).toMatchObject({ title: "Bia não reconheceu um pagamento", url: "/amigos/u1" });
  expect(activityNote({ ...base, kind: "invite_accepted" })).toMatchObject({ title: "Bia aceitou o convite", url: "/amigos/u1" });
  expect(activityNote({ ...base, kind: "join_requested", groupId: "g1", data: { groupName: "Trilha" } }))
    .toMatchObject({ title: "Bia pediu para entrar em “Trilha”", url: "/grupos/g1", body: "" });
});
