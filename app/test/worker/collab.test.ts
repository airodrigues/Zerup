import { beforeAll, describe, expect, it } from "vitest";
import { addAndJoin, call, ownerCookie } from "./helpers";

let ale: { id: string; cookie: string };
let bia: { id: string; cookie: string };
let caio: { id: string; cookie: string };
let duda: { id: string; cookie: string };
let casa: string;
let viagem: string;

let seq = 0;
const guid = () => `guid-collab-${++seq}-${Math.random().toString(36).slice(2)}`;
const HOJE = "2026-11-30";
const WA = "https://chat.whatsapp.com/AbCdEf123456GhIjKlMnOp";

const grupo = async (cookie: string, id: string) => (await call("GET", "/api/groups/" + id, { cookie })).body.group;

beforeAll(async () => {
  const cookie = await ownerCookie();
  ale = { id: (await call("GET", "/api/me", { cookie })).body.user.id, cookie };
  bia = await addAndJoin(cookie, { name: "Bia", phone: "21998760202" });
  caio = await addAndJoin(cookie, { name: "Caio", phone: "31987650204" });
  duda = await addAndJoin(cookie, { name: "Duda", phone: "41987650205" });
  casa = (await call("POST", "/api/groups", { cookie, body: { name: "Casa", memberIds: [bia.id] } })).body.group.id;
  viagem = (await call("POST", "/api/groups", { cookie, body: { name: "Viagem", memberIds: [bia.id, caio.id] } })).body.group.id;
});

describe("grupo de WhatsApp", () => {
  it("guarda o link normalizado e recusa o que não é convite de grupo", async () => {
    const g = await grupo(ale.cookie, casa);
    const ruim = await call("PATCH", "/api/groups/" + casa, { cookie: ale.cookie, body: { whatsappUrl: "https://wa.me/5511987654321", version: g.version } });
    expect(ruim.status).toBe(400);
    expect(ruim.body.field).toBe("whatsappUrl");

    const ok = await call("PATCH", "/api/groups/" + casa, {
      cookie: ale.cookie,
      body: { whatsappUrl: "  entra aí: chat.whatsapp.com/AbCdEf123456GhIjKlMnOp?x=1 ", version: g.version },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.group.whatsappUrl).toBe(WA);

    const desfeito = await call("PATCH", "/api/groups/" + casa, { cookie: bia.cookie, body: { whatsappUrl: null, version: ok.body.group.version } });
    expect(desfeito.status).toBe(403);
  });
});

describe("link de convite do grupo", () => {
  it("quem tem conta pede entrada e aguarda aprovação sem criar amizades", async () => {
    const criado = await call("POST", "/api/groups/" + casa + "/invite-link", { cookie: ale.cookie });
    const code = criado.body.group.inviteCode;
    expect(code).toMatch(/^[A-Za-z0-9_-]{20,}$/);

    const info = await call("GET", "/api/group-invites/" + code, { cookie: duda.cookie });
    expect(info.body).toMatchObject({ groupName: "Casa", memberCount: 2, alreadyMember: false });

    const entrou = await call("POST", "/api/group-invites/" + code + "/join", { cookie: duda.cookie });
    expect(entrou.status).toBe(202);
    expect((await call("GET","/api/groups/"+casa,{cookie:duda.cookie})).status).toBe(404);
    const request = (await grupo(ale.cookie,casa)).requests[0];
    const path = "/api/groups/"+casa+"/requests/"+request.id;
    expect((await call("POST",path,{cookie:bia.cookie,body:{approve:true}})).status).toBe(403);
    expect((await call("POST",path,{cookie:ale.cookie,body:{approve:true}})).status).toBe(200);
    expect(entrou.body.groupId).toBe(casa);
    expect((await grupo(duda.cookie, casa)).memberCount).toBe(3);
    const amigos = await call("GET", "/api/people", { cookie: duda.cookie });
    expect(amigos.body.people.map((p: any) => p.name)).not.toContain("Bia");

    // entrar de novo não duplica
    await call("POST", "/api/group-invites/" + code + "/join", { cookie: duda.cookie });
    expect((await grupo(duda.cookie, casa)).memberCount).toBe(3);
  });

  it("link revogado ou inexistente é 404 e não coloca ninguém no grupo", async () => {
    const code = (await grupo(ale.cookie, casa)).inviteCode;
    await call("DELETE", "/api/groups/" + casa + "/invite-link", { cookie: ale.cookie });
    expect((await call("GET", "/api/group-invites/" + code, { cookie: caio.cookie })).status).toBe(404);
    expect((await call("POST", "/api/group-invites/" + code + "/join", { cookie: caio.cookie })).status).toBe(404);
    expect((await call("POST", "/api/group-invites/qualquercoisa/join", { cookie: caio.cookie })).status).toBe(404);
    expect((await call("GET", "/api/groups/" + casa, { cookie: caio.cookie })).status).toBe(404);
    expect((await call("GET", "/api/group-invites/" + code)).status).toBe(401);
  });
});

describe("notas do grupo", () => {
  it("salvar sobre versão antiga dá 409 e devolve o texto que ganhou", async () => {
    const g = await grupo(ale.cookie, casa);
    expect(g.notes).toMatchObject({ text: "", version: 0 });
    const a = await call("PUT", "/api/groups/" + casa + "/notes", { cookie: ale.cookie, body: { text: "Senha do wifi: praia123", version: 0 } });
    expect(a.status).toBe(200);
    expect(a.body.group.notes).toMatchObject({ text: "Senha do wifi: praia123", version: 1, updatedByName: "Alê" });

    const b = await call("PUT", "/api/groups/" + casa + "/notes", { cookie: bia.cookie, body: { text: "Lista de compras", version: 0 } });
    expect(b.status).toBe(409);
    expect(b.body.notes.text).toBe("Senha do wifi: praia123");
    expect((await grupo(bia.cookie, casa)).notes.text).toBe("Senha do wifi: praia123");

    const c = await call("PUT", "/api/groups/" + casa + "/notes", { cookie: bia.cookie, body: { text: "Senha do wifi: praia123\nLista de compras", version: 1 } });
    expect(c.status).toBe(200);
    expect(c.body.group.notes.version).toBe(2);
  });
});

describe("divisão padrão do grupo", () => {
  it("guarda a divisão e recusa quem não é do grupo", async () => {
    const g = await grupo(ale.cookie, casa);
    const split = { type: "shares", shares: { [ale.id]: 200, [bia.id]: 100 } };
    const ok = await call("PATCH", "/api/groups/" + casa, { cookie: ale.cookie, body: { defaultSplit: split, version: g.version } });
    expect(ok.status).toBe(200);
    expect(ok.body.group.defaultSplit).toEqual(split);
    const fora = await call("PATCH", "/api/groups/" + casa, {
      cookie: ale.cookie,
      body: { defaultSplit: { type: "equal", userIds: [ale.id, caio.id] }, version: ok.body.group.version },
    });
    expect(fora.status).toBe(400);
  });
});

describe("comentários e atividade", () => {
  let expenseId: string;

  it("lançar despesa avisa os outros como não lida, e quem lançou já vê como lida", async () => {
    await call("POST", "/api/activity/read", { cookie: bia.cookie });
    const res = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: { guid: guid(), groupId: viagem, description: "Pedágio", costMinor: 3000, currencyCode: "BRL", date: HOJE, paid: { [ale.id]: 3000 }, split: { type: "equal", userIds: [ale.id, bia.id, caio.id] } },
    });
    expenseId = res.body.expense.id;

    const daBia = await call("GET", "/api/activity", { cookie: bia.cookie });
    expect(daBia.body.unread).toBe(1);
    expect(daBia.body.items[0]).toMatchObject({
      kind: "expense_created",
      expenseId,
      groupId: viagem,
      read: false,
      actor: { name: "Alê" },
      data: { description: "Pedágio", costMinor: 3000, currency: "BRL", groupName: "Viagem" },
    });
    const doAle = await call("GET", "/api/activity", { cookie: ale.cookie });
    expect(doAle.body.items[0]).toMatchObject({ kind: "expense_created", read: true });
    // quem não é do grupo não recebe
    const daDuda = await call("GET", "/api/activity", { cookie: duda.cookie });
    expect(daDuda.body.items.find((i: any) => i.expenseId === expenseId)).toBeUndefined();

    await call("POST", "/api/activity/read", { cookie: bia.cookie });
    expect((await call("GET", "/api/activity", { cookie: bia.cookie })).body.unread).toBe(0);
  });

  it("marca leitura por item, por despesa e por grupo sem apagar outras não lidas", async () => {
    await call("POST", "/api/activity/read", { cookie: bia.cookie });
    const d1 = (await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: { guid: guid(), groupId: viagem, description: "Café", costMinor: 1000, currencyCode: "BRL", date: HOJE, paid: { [ale.id]: 1000 }, split: { type: "equal", userIds: [ale.id, bia.id] } },
    })).body.expense.id;
    const d2 = (await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: { guid: guid(), groupId: viagem, description: "Almoço", costMinor: 2000, currencyCode: "BRL", date: HOJE, paid: { [ale.id]: 2000 }, split: { type: "equal", userIds: [ale.id, bia.id] } },
    })).body.expense.id;
    const g2 = (await call("POST", "/api/groups", { cookie: ale.cookie, body: { name: "Churrasco", groupType: "event", memberIds: [bia.id] } })).body.group.id;

    let feed = (await call("GET", "/api/activity", { cookie: bia.cookie })).body;
    expect(feed.unread).toBe(3);

    const itemAlmoço = feed.items.find((i: any) => i.expenseId === d2);
    await call("POST", "/api/activity/read", { cookie: bia.cookie, body: { id: itemAlmoço.id } });
    feed = (await call("GET", "/api/activity", { cookie: bia.cookie })).body;
    expect(feed.unread).toBe(2);

    await call("POST", "/api/activity/read", { cookie: bia.cookie, body: { expenseId: d1 } });
    feed = (await call("GET", "/api/activity", { cookie: bia.cookie })).body;
    expect(feed.unread).toBe(1);

    await call("POST", "/api/activity/read", { cookie: bia.cookie, body: { groupId: g2 } });
    feed = (await call("GET", "/api/activity", { cookie: bia.cookie })).body;
    expect(feed.unread).toBe(0);
  });

  it("comentar, listar e apagar só o próprio", async () => {
    const vazio = await call("POST", "/api/expenses/" + expenseId + "/comments", { cookie: bia.cookie, body: { body: "   " } });
    expect(vazio.status).toBe(400);
    const c1 = await call("POST", "/api/expenses/" + expenseId + "/comments", { cookie: bia.cookie, body: { body: "  Paguei no cartão  " } });
    expect(c1.status).toBe(200);
    const lista = await call("GET", "/api/expenses/" + expenseId + "/comments", { cookie: caio.cookie });
    expect(lista.body.comments).toMatchObject([{ userName: "Bia", body: "Paguei no cartão" }]);

    const aviso = await call("GET", "/api/activity", { cookie: ale.cookie });
    expect(aviso.body.items[0]).toMatchObject({ kind: "comment_added", read: false, data: { text: "Paguei no cartão" } });

    expect((await call("DELETE", "/api/comments/" + c1.body.id, { cookie: caio.cookie })).status).toBe(403);
    expect((await call("DELETE", "/api/comments/" + c1.body.id, { cookie: bia.cookie })).status).toBe(200);
    expect((await call("GET", "/api/expenses/" + expenseId + "/comments", { cookie: ale.cookie })).body.comments).toEqual([]);
  });

  it("quem não pode ver a despesa não lê nem comenta", async () => {
    expect((await call("GET", "/api/expenses/" + expenseId + "/comments", { cookie: duda.cookie })).status).toBe(404);
    expect((await call("POST", "/api/expenses/" + expenseId + "/comments", { cookie: duda.cookie, body: { body: "oi" } })).status).toBe(404);
  });
});

describe("acertar tudo", () => {
  it("cria um acerto por contexto e moeda e zera o saldo entre os dois", async () => {
    const lancar = (cookie: string, body: Record<string, unknown>) =>
      call("POST", "/api/expenses", { cookie, body: { guid: guid(), description: "x", currencyCode: "BRL", date: HOJE, ...body } });
    // grupo Casa: Bia deve 50 a Alê; fora de grupo: Alê deve 20 a Bia; em dólar: Bia deve 10 a Alê
    await lancar(ale.cookie, { groupId: casa, costMinor: 10000, paid: { [ale.id]: 10000 }, split: { type: "equal", userIds: [ale.id, bia.id] } });
    await lancar(bia.cookie, { costMinor: 4000, paid: { [bia.id]: 4000 }, split: { type: "equal", userIds: [ale.id, bia.id] } });
    await lancar(ale.cookie, { costMinor: 2000, currencyCode: "USD", paid: { [ale.id]: 2000 }, split: { type: "equal", userIds: [ale.id, bia.id] } });

    const antes = await call("GET", "/api/friends/" + bia.id, { cookie: ale.cookie });
    expect(antes.body.contexts.length).toBeGreaterThanOrEqual(3);

    const res = await call("POST", "/api/payments/settle-all", { cookie: ale.cookie, body: { friendId: bia.id, date: HOJE } });
    expect(res.status).toBe(200);
    expect(res.body.created + res.body.pending).toBe(antes.body.contexts.reduce((n: number, c: any) => n + c.balances.length, 0));

    const reports = await call("GET","/api/payments/reports",{cookie:bia.cookie});
    expect(reports.body).toHaveLength(1);
    expect((await call("POST","/api/payments/reports/"+reports.body[0].id,{cookie:bia.cookie,body:{status:"confirmed"}})).status).toBe(200);
    const depois = await call("GET", "/api/friends/" + bia.id, { cookie: ale.cookie });
    expect(depois.body.balances).toEqual([]);
    expect(depois.body.contexts).toEqual([]);
    expect((await call("GET", "/api/friends/" + ale.id, { cookie: bia.cookie })).body.balances).toEqual([]);

    const denovo = await call("POST", "/api/payments/settle-all", { cookie: ale.cookie, body: { friendId: bia.id, date: HOJE } });
    expect(denovo.status).toBe(400);
  });
});
