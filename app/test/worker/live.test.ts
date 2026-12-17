import { beforeAll, describe, expect, it } from "vitest";
import { addAndJoin, call, ownerCookie } from "./helpers";

let ale: { id: string; cookie: string };
let bia: { id: string; cookie: string };
let caio: { id: string; cookie: string };
let duda: { id: string; cookie: string };
let grupo: string;
const HOJE = "2026-11-30";

const item = (state: any, name: string) => state.items.find((i: any) => i.name === name).id;

beforeAll(async () => {
  const cookie = await ownerCookie();
  ale = { id: (await call("GET", "/api/me", { cookie })).body.user.id, cookie };
  bia = await addAndJoin(cookie, { name: "Bia", phone: "21998760302" });
  caio = await addAndJoin(cookie, { name: "Caio", phone: "31987650304" });
  duda = await addAndJoin(cookie, { name: "Duda", phone: "41987650305" });
  grupo = (await call("POST", "/api/groups", { cookie, body: { name: "Pizzaria", memberIds: [bia.id, caio.id] } })).body.group.id;
});

describe("divisão ao vivo", () => {
  let id: string;
  let state: any;

  it("cria a sessão com os membros do grupo como participantes", async () => {
    const res = await call("POST", "/api/live", {
      cookie: ale.cookie,
      body: {
        title: "Pizza de sexta",
        currencyCode: "BRL",
        date: HOJE,
        groupId: grupo,
        payerId: ale.id,
        items: [
          { name: "Pizza grande", amountMinor: 6000 },
          { name: "Suco", amountMinor: 900 },
          { name: "Cerveja", amountMinor: 1500 },
        ],
        adjustments: [{ name: "Taxa de serviço", amountMinor: 840 }],
      },
    });
    expect(res.status).toBe(200);
    state = res.body.state;
    id = state.id;
    expect(state.participants.map((p: any) => p.name).sort()).toEqual(["Alê", "Bia", "Caio"]);
    expect(state.items.every((i: any) => i.claimedBy.length === 0)).toBe(true);
  });

  it("quem não é participante não vê nem altera", async () => {
    expect((await call("GET", "/api/live/" + id, { cookie: duda.cookie })).status).toBe(404);
    expect((await call("POST", "/api/live/" + id + "/claim", { cookie: duda.cookie, body: { itemId: item(state, "Suco"), on: true } })).status).toBe(404);
    expect((await call("GET", "/api/live/" + id)).status).toBe(401);
    expect((await call("GET", "/api/live/naoexiste", { cookie: ale.cookie })).status).toBe(404);
  });

  it("cada um marca o seu; só quem criou marca por outra pessoa", async () => {
    const pizza = item(state, "Pizza grande");
    await call("POST", "/api/live/" + id + "/claim", { cookie: ale.cookie, body: { itemId: pizza, on: true } });
    const r = await call("POST", "/api/live/" + id + "/claim", { cookie: bia.cookie, body: { itemId: pizza, on: true } });
    expect(r.body.state.items.find((i: any) => i.id === pizza).claimedBy.sort()).toEqual([ale.id, bia.id].sort());

    const porOutro = await call("POST", "/api/live/" + id + "/claim", { cookie: bia.cookie, body: { itemId: pizza, userId: caio.id, on: true } });
    expect(porOutro.status).toBe(403);
    const criador = await call("POST", "/api/live/" + id + "/claim", { cookie: ale.cookie, body: { itemId: item(state, "Cerveja"), userId: caio.id, on: true } });
    expect(criador.status).toBe(200);

    // desmarcar
    await call("POST", "/api/live/" + id + "/claim", { cookie: bia.cookie, body: { itemId: pizza, on: false } });
    const depois = await call("GET", "/api/live/" + id, { cookie: caio.cookie });
    expect(depois.body.state.items.find((i: any) => i.id === pizza).claimedBy).toEqual([ale.id]);
    await call("POST", "/api/live/" + id + "/claim", { cookie: bia.cookie, body: { itemId: pizza, on: true } });
  });

  it("não fecha com item sem dono, e diz qual", async () => {
    const res = await call("POST", "/api/live/" + id + "/close", { cookie: ale.cookie });
    expect(res.status).toBe(400);
    expect(res.body.message).toContain("Suco");
    expect((await call("POST", "/api/live/" + id + "/close", { cookie: bia.cookie })).status).toBe(403);
  });

  it("fecha numa despesa por itens, com a taxa rateada, e fechar de novo devolve a mesma", async () => {
    await call("POST", "/api/live/" + id + "/claim", { cookie: bia.cookie, body: { itemId: item(state, "Suco"), on: true } });
    const res = await call("POST", "/api/live/" + id + "/close", { cookie: ale.cookie });
    expect(res.status).toBe(200);
    const expenseId = res.body.expenseId;

    const e = (await call("GET", "/api/expenses/" + expenseId, { cookie: bia.cookie })).body.expense;
    expect(e).toMatchObject({ description: "Pizza de sexta", costMinor: 9240, splitType: "itemized", groupId: grupo });
    // consumo: Alê 30,00; Bia 39,00; Caio 15,00 (total 84,00); taxa de 8,40 = 10% de cada
    const owed = Object.fromEntries(e.shares.map((s: any) => [s.userId, s.owedMinor]));
    expect(owed).toEqual({ [ale.id]: 3300, [bia.id]: 4290, [caio.id]: 1650 });
    expect(e.shares.find((s: any) => s.userId === ale.id).paidMinor).toBe(9240);
    expect(e.split.items).toHaveLength(3);

    const denovo = await call("POST", "/api/live/" + id + "/close", { cookie: ale.cookie });
    expect(denovo.body.expenseId).toBe(expenseId);
    const lista = await call("GET", "/api/expenses?groupId=" + grupo, { cookie: ale.cookie });
    expect(lista.body.expenses.filter((x: any) => x.description === "Pizza de sexta")).toHaveLength(1);

    // depois de fechada, ninguém marca mais nada
    const tarde = await call("POST", "/api/live/" + id + "/claim", { cookie: caio.cookie, body: { itemId: item(state, "Suco"), on: true } });
    expect(tarde.status).toBe(410);
  });
});

describe("divisão ao vivo entre amigos, com gente sem conta", () => {
  it("quem criou acrescenta alguém à mesa e marca por ela", async () => {
    const res = await call("POST", "/api/live", {
      cookie: ale.cookie,
      body: { title: "Lanche", currencyCode: "BRL", date: HOJE, friendIds: [bia.id], payerId: bia.id, items: [{ name: "Coxinha", amountMinor: 1000 }, { name: "Pastel", amountMinor: 1200 }] },
    });
    const id = res.body.state.id;
    const comVo = await call("POST", "/api/live/" + id + "/people", { cookie: ale.cookie, body: { name: "Vó Nena" } });
    expect(comVo.status).toBe(200);
    const vo = comVo.body.state.participants.find((p: any) => p.name === "Vó Nena");
    expect(vo).toBeTruthy();
    expect((await call("POST", "/api/live/" + id + "/people", { cookie: bia.cookie, body: { name: "Intruso" } })).status).toBe(403);

    const st = comVo.body.state;
    await call("POST", "/api/live/" + id + "/claim", { cookie: ale.cookie, body: { itemId: item(st, "Coxinha"), userId: vo.id, on: true } });
    await call("POST", "/api/live/" + id + "/claim", { cookie: ale.cookie, body: { itemId: item(st, "Pastel"), on: true } });

    // quem criou corrige a conta: tira um item e põe outro
    const novo = await call("POST", "/api/live/" + id + "/items", { cookie: ale.cookie, body: { name: "Refri", amountMinor: 600 } });
    expect(novo.body.state.items).toHaveLength(3);
    const semRefri = await call("DELETE", "/api/live/" + id + "/items/" + item(novo.body.state, "Refri"), { cookie: ale.cookie });
    expect(semRefri.body.state.items).toHaveLength(2);

    const fechou = await call("POST", "/api/live/" + id + "/close", { cookie: ale.cookie });
    expect(fechou.status).toBe(200);
    const e = (await call("GET", "/api/expenses/" + fechou.body.expenseId, { cookie: ale.cookie })).body.expense;
    const owed = Object.fromEntries(e.shares.map((s: any) => [s.userId, s.owedMinor]));
    expect(owed[vo.id]).toBe(1000);
    expect(owed[ale.id]).toBe(1200);
    expect(e.shares.find((s: any) => s.userId === bia.id)).toMatchObject({ paidMinor: 2200, owedMinor: 0 });
  });

  it("recusa conta sem itens, desconto maior que a conta e pagador de fora", async () => {
    const base = { title: "X", currencyCode: "BRL", date: HOJE, friendIds: [bia.id], payerId: ale.id };
    expect((await call("POST", "/api/live", { cookie: ale.cookie, body: { ...base, items: [] } })).status).toBe(400);
    expect((await call("POST", "/api/live", { cookie: ale.cookie, body: { ...base, payerId: duda.id, items: [{ name: "a", amountMinor: 100 }] } })).status).toBe(400);
    expect((await call("POST", "/api/live", { cookie: ale.cookie, body: { ...base, friendIds: [], items: [{ name: "a", amountMinor: 100 }] } })).status).toBe(400);

    const res = await call("POST", "/api/live", {
      cookie: ale.cookie,
      body: { ...base, items: [{ name: "a", amountMinor: 1000 }], adjustments: [{ name: "Cupom", amountMinor: -1500 }] },
    });
    const id = res.body.state.id;
    await call("POST", "/api/live/" + id + "/claim", { cookie: ale.cookie, body: { itemId: res.body.state.items[0].id, on: true } });
    const fechar = await call("POST", "/api/live/" + id + "/close", { cookie: ale.cookie });
    expect(fechar.status).toBe(400);
    expect(fechar.body.message).toMatch(/desconto/i);
  });
});
