import { beforeAll, describe, expect, it } from "vitest";
import { addAndJoin, call, db, ownerCookie } from "./helpers";

/** Elenco fixo do arquivo: Alê (dono), Bia, Caio e Duda com conta; Vó é placeholder sem celular. */
let ale: { id: string; cookie: string };
let bia: { id: string; cookie: string };
let caio: { id: string; cookie: string };
let duda: { id: string; cookie: string };
let voId: string;
let casa: string;

let seq = 0;
const guid = () => `guid-teste-${++seq}-${Math.random().toString(36).slice(2)}`;
const HOJE = "2026-11-30";

const despesa = (over: Record<string, unknown>) => ({
  guid: guid(),
  description: "Mercado",
  costMinor: 9000,
  currencyCode: "BRL",
  date: HOJE,
  ...over,
});

const saldoCom = async (cookie: string, otherId: string) => {
  const res = await call("GET", "/api/balances", { cookie });
  const f = res.body.friends.find((x: any) => x.person.id === otherId);
  return f ? f.balances : null;
};

beforeAll(async () => {
  const cookie = await ownerCookie();
  const me = await call("GET", "/api/me", { cookie });
  ale = { id: me.body.user.id, cookie };
  bia = await addAndJoin(cookie, { name: "Bia", phone: "21998760102" });
  caio = await addAndJoin(cookie, { name: "Caio", phone: "31987650104" });
  duda = await addAndJoin(cookie, { name: "Duda", phone: "41987650105" });
  voId = (await call("POST", "/api/people", { cookie, body: { name: "Vó" } })).body.person.id;
  const g = await call("POST", "/api/groups", {
    cookie,
    body: { name: "Casa", groupType: "home", memberIds: [bia.id, caio.id] },
  });
  expect(g.status).toBe(200);
  casa = g.body.group.id;
});

describe("grupos", () => {
  it("quem cria vira membro, sem criar amizades entre os membros", async () => {
    const g = await call("GET", "/api/groups/" + casa, { cookie: bia.cookie });
    expect(g.status).toBe(200);
    expect(g.body.group.members.map((m: any) => m.name).sort()).toEqual(["Alê", "Bia", "Caio"]);
    const amigosDaBia = await call("GET", "/api/people", { cookie: bia.cookie });
    expect(amigosDaBia.body.people.map((p: any) => p.name)).not.toContain("Caio");
  });

  it("quem não é membro não vê o grupo", async () => {
    expect((await call("GET", "/api/groups/" + casa, { cookie: duda.cookie })).status).toBe(404);
    expect((await call("GET", "/api/expenses?groupId=" + casa, { cookie: duda.cookie })).status).toBe(404);
    const lista = await call("GET", "/api/groups", { cookie: duda.cookie });
    expect(lista.body.groups).toEqual([]);
  });

  it("só entra no grupo quem é amigo de quem adiciona", async () => {
    const estranho = await call("POST", "/api/groups/" + casa + "/members", { cookie: bia.cookie, body: { personId: duda.id } });
    expect(estranho.status).toBe(403);
    const ok = await call("POST", "/api/groups/" + casa + "/members", { cookie: ale.cookie, body: { personId: voId } });
    expect(ok.status).toBe(200);
    expect(ok.body.group.memberCount).toBe(4);
  });

  it("lista e detalhe dizem com quem o grupo é, sem contar quem pergunta", async () => {
    const doAle = (await call("GET", "/api/groups", { cookie: ale.cookie })).body.groups.find((g: any) => g.id === casa);
    expect(doAle.memberNames).toHaveLength(3);
    expect(doAle.memberNames).toEqual(expect.arrayContaining(["Bia", "Caio"]));
    expect(doAle.memberNames).not.toContain("Alê");
    const daBia = (await call("GET", "/api/groups/" + casa, { cookie: bia.cookie })).body.group;
    expect(daBia.memberNames).toContain("Alê");
    expect(daBia.memberNames).not.toContain("Bia");
  });

  it("renomear exige a versão atual", async () => {
    const g = (await call("GET", "/api/groups/" + casa, { cookie: ale.cookie })).body.group;
    const ok = await call("PATCH", "/api/groups/" + casa, { cookie: ale.cookie, body: { name: "Casa da praia", version: g.version } });
    expect(ok.status).toBe(200);
    expect(ok.body.group.name).toBe("Casa da praia");
    const velho = await call("PATCH", "/api/groups/" + casa, { cookie: ale.cookie, body: { name: "Outro", version: g.version } });
    expect(velho.status).toBe(409);
  });
});

describe("despesa em grupo", () => {
  let id: string;

  it("divide igual e os saldos aparecem para cada um", async () => {
    const res = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: despesa({ groupId: casa, paid: { [ale.id]: 9000 }, split: { type: "equal", userIds: [ale.id, bia.id, caio.id] } }),
    });
    expect(res.status).toBe(200);
    id = res.body.expense.id;
    expect(res.body.expense.shares).toHaveLength(3);
    expect(res.body.expense.shares.find((s: any) => s.userId === bia.id)).toMatchObject({ paidMinor: 0, owedMinor: 3000 });

    expect(await saldoCom(ale.cookie, bia.id)).toEqual([{ currency: "BRL", amountMinor: 3000 }]);
    expect(await saldoCom(bia.cookie, ale.id)).toEqual([{ currency: "BRL", amountMinor: -3000 }]);
    expect(await saldoCom(bia.cookie, caio.id)).toBeNull();
    const totalAle = (await call("GET", "/api/balances", { cookie: ale.cookie })).body.totals;
    expect(totalAle).toEqual([{ currency: "BRL", amountMinor: 6000 }]);

    const g = (await call("GET", "/api/groups/" + casa, { cookie: caio.cookie })).body.group;
    expect(g.myBalances).toEqual([{ currency: "BRL", amountMinor: -3000 }]);
    expect(g.debts).toEqual([{ from: caio.id, to: ale.id, amount: 3000, currency: "BRL" }]);
    const admin = (await call("GET", "/api/groups/" + casa, { cookie: ale.cookie })).body.group;
    expect(admin.debts).toEqual([
      { from: bia.id, to: ale.id, amount: 3000, currency: "BRL" },
      { from: caio.id, to: ale.id, amount: 3000, currency: "BRL" },
    ].sort((a, b) => (a.from < b.from ? -1 : 1)));
  });

  it("total que não divide redondo fecha exato", async () => {
    const res = await call("POST", "/api/expenses", {
      cookie: bia.cookie,
      body: despesa({ groupId: casa, costMinor: 1000, description: "Pão", paid: { [bia.id]: 1000 }, split: { type: "equal", userIds: [ale.id, bia.id, caio.id] } }),
    });
    const owed = res.body.expense.shares.map((s: any) => s.owedMinor);
    expect(owed.reduce((a: number, b: number) => a + b, 0)).toBe(1000);
    expect(owed.sort()).toEqual([333, 333, 334]);
    await call("DELETE", "/api/expenses/" + res.body.expense.id, { cookie: bia.cookie });
  });

  it("recusa divisão que não fecha, dizendo quanto falta", async () => {
    const falta = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: despesa({ groupId: casa, paid: { [ale.id]: 9000 }, split: { type: "exact", amounts: { [ale.id]: 5000, [bia.id]: 3000 } } }),
    });
    expect(falta.status).toBe(400);
    expect(falta.body.message).toMatch(/Faltam R\$\s10,00/);

    const pct = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: despesa({ groupId: casa, paid: { [ale.id]: 9000 }, split: { type: "percent", percents: { [ale.id]: 5000, [bia.id]: 4000 } } }),
    });
    expect(pct.status).toBe(400);
    expect(pct.body.message).toMatch(/Faltam 10% /);

    const pago = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: despesa({ groupId: casa, paid: { [ale.id]: 8000 }, split: { type: "equal", userIds: [ale.id, bia.id] } }),
    });
    expect(pago.status).toBe(400);
    expect(pago.body.field).toBe("paid");
  });

  it("recusa quem não é do grupo, e quem não é membro não lança", async () => {
    const fora = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: despesa({ groupId: casa, paid: { [ale.id]: 9000 }, split: { type: "equal", userIds: [ale.id, duda.id] } }),
    });
    expect(fora.status).toBe(400);
    const intruso = await call("POST", "/api/expenses", {
      cookie: duda.cookie,
      body: despesa({ groupId: casa, paid: { [duda.id]: 9000 }, split: { type: "equal", userIds: [duda.id] } }),
    });
    expect(intruso.status).toBe(404);
  });

  it("reenviar a mesma criação não duplica", async () => {
    const body = despesa({ groupId: casa, description: "Gás", costMinor: 12000, paid: { [caio.id]: 12000 }, split: { type: "equal", userIds: [ale.id, bia.id, caio.id] } });
    const a = await call("POST", "/api/expenses", { cookie: caio.cookie, body });
    const b = await call("POST", "/api/expenses", { cookie: caio.cookie, body });
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.body.expense.id).toBe(a.body.expense.id);
    const n = await db().prepare("SELECT COUNT(*) AS n FROM expenses WHERE description = 'Gás'").first<{ n: number }>();
    expect(n!.n).toBe(1);
    // outra pessoa usando o mesmo guid é conflito, não acesso à despesa alheia
    const alheio = await call("POST", "/api/expenses", { cookie: bia.cookie, body });
    expect(alheio.status).toBe(409);
    await call("DELETE", "/api/expenses/" + a.body.expense.id, { cookie: caio.cookie });
  });

  it("editar exige a versão; quem chega depois recebe 409 e nada é sobrescrito", async () => {
    const atual = (await call("GET", "/api/expenses/" + id, { cookie: ale.cookie })).body.expense;
    const corpo = (costMinor: number, version: number) => ({
      guid: atual.guid,
      description: "Mercado do mês",
      costMinor,
      currencyCode: "BRL",
      date: HOJE,
      paid: { [ale.id]: costMinor },
      split: { type: "equal", userIds: [ale.id, bia.id, caio.id] },
      version,
    });
    const primeira = await call("PUT", "/api/expenses/" + id, { cookie: ale.cookie, body: corpo(12000, atual.version) });
    expect(primeira.status).toBe(200);
    expect(primeira.body.expense.version).toBe(atual.version + 1);
    expect(primeira.body.expense.shares.find((s: any) => s.userId === bia.id).owedMinor).toBe(4000);

    const atrasada = await call("PUT", "/api/expenses/" + id, { cookie: bia.cookie, body: corpo(30000, atual.version) });
    expect(atrasada.status).toBe(409);
    const depois = (await call("GET", "/api/expenses/" + id, { cookie: caio.cookie })).body.expense;
    expect(depois.costMinor).toBe(12000);
    expect(depois.shares.reduce((a: number, s: any) => a + s.owedMinor, 0)).toBe(12000);
    expect(await saldoCom(ale.cookie, bia.id)).toEqual([{ currency: "BRL", amountMinor: 4000 }]);
  });

  it("guarda o método de divisão para a edição reabrir igual", async () => {
    const res = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: despesa({ groupId: casa, description: "Luz", costMinor: 10000, paid: { [ale.id]: 10000 }, split: { type: "shares", shares: { [ale.id]: 200, [bia.id]: 100, [caio.id]: 100 } } }),
    });
    expect(res.body.expense.splitType).toBe("shares");
    expect(res.body.expense.split).toEqual({ type: "shares", shares: { [ale.id]: 200, [bia.id]: 100, [caio.id]: 100 } });
    expect(res.body.expense.shares.find((s: any) => s.userId === ale.id).owedMinor).toBe(5000);
    await call("DELETE", "/api/expenses/" + res.body.expense.id, { cookie: ale.cookie });
  });

  it("excluída sai de todo saldo; restaurada, volta", async () => {
    const del = await call("DELETE", "/api/expenses/" + id, { cookie: bia.cookie });
    expect(del.status).toBe(200);
    expect(del.body.expense.deletedAt).not.toBeNull();
    expect(await saldoCom(ale.cookie, bia.id)).toEqual([]);
    expect((await call("GET", "/api/groups/" + casa, { cookie: ale.cookie })).body.group.debts).toEqual([]);
    const lista = await call("GET", "/api/expenses?groupId=" + casa, { cookie: ale.cookie });
    expect(lista.body.expenses.map((e: any) => e.id)).not.toContain(id);
    const comExcluidas = await call("GET", "/api/expenses?groupId=" + casa + "&deleted=1", { cookie: ale.cookie });
    expect(comExcluidas.body.expenses.map((e: any) => e.id)).toContain(id);

    const editar = await call("PUT", "/api/expenses/" + id, { cookie: ale.cookie, body: despesa({ paid: { [ale.id]: 9000 }, split: { type: "equal", userIds: [ale.id] }, version: del.body.expense.version }) });
    expect(editar.status).toBe(410);

    const res = await call("POST", "/api/expenses/" + id + "/restore", { cookie: caio.cookie });
    expect(res.body.expense.deletedAt).toBeNull();
    expect(await saldoCom(ale.cookie, bia.id)).toEqual([{ currency: "BRL", amountMinor: 4000 }]);
  });

  it("acerto zera o saldo entre os dois e não é editável", async () => {
    const report = await call("POST", "/api/payments", {
      cookie: bia.cookie,
      body: { guid: guid(), groupId: casa, fromUserId: bia.id, toUserId: ale.id, amountMinor: 4000, currencyCode: "BRL", date: HOJE },
    });
    expect(report.status).toBe(202);
    const confirm = (cookie:string) => call("POST","/api/payments/reports/"+report.body.id,{cookie,body:{status:"confirmed"}});
    expect((await confirm(bia.cookie)).status).toBe(404);
    expect(await saldoCom(ale.cookie,bia.id)).toEqual([{currency:"BRL",amountMinor:4000}]);
    const pay = await confirm(ale.cookie);
    expect(pay.status).toBe(200);
    expect((await confirm(ale.cookie)).status).toBe(409);
    expect(pay.body.expense.isPayment).toBe(true);
    expect(await saldoCom(ale.cookie, bia.id)).toEqual([]);
    expect(await saldoCom(ale.cookie, caio.id)).toEqual([{ currency: "BRL", amountMinor: 4000 }]);
    const edit = await call("PUT", "/api/expenses/" + pay.body.expense.id, { cookie: bia.cookie, body: despesa({ paid: { [bia.id]: 9000 }, split: { type: "equal", userIds: [ale.id] }, version: 1 }) });
    expect(edit.status).toBe(400);
  });

  it("de quatro participantes, remove quem não teve lançamentos e mantém o grupo aberto", async () => {
    const antes = (await call("GET", "/api/groups/" + casa, { cookie: ale.cookie })).body.group;
    expect(antes.memberCount).toBe(4);
    expect(antes.hasActivity).toBe(true);
    expect(antes.members.find((m: any) => m.id === voId).hasActivity).toBe(false);
    expect(antes.members.find((m: any) => m.id === bia.id)).toMatchObject({ hasActivity: true, balances: [] });
    const devendo = await call("DELETE", "/api/groups/" + casa + "/members/" + caio.id, { cookie: ale.cookie });
    expect(devendo.status).toBe(409);
    const pago = await call("DELETE", "/api/groups/" + casa + "/members/" + bia.id, { cookie: ale.cookie });
    expect(pago.status).toBe(409);
    const quite = await call("DELETE", "/api/groups/" + casa + "/members/" + voId, { cookie: ale.cookie });
    expect(quite.status).toBe(200);
    expect(quite.body.group.memberCount).toBe(3);
    expect(quite.body.group.deletedAt).toBeNull();
    expect(quite.body.group.debts).toEqual(antes.debts);
  });

  it("recusa excluir grupo com despesas e preserva os saldos", async () => {
    expect((await call("DELETE", "/api/groups/" + casa, { cookie: ale.cookie })).status).toBe(409);
    expect(await saldoCom(ale.cookie, caio.id)).toEqual([{ currency: "BRL", amountMinor: 4000 }]);
    expect((await call("GET", "/api/groups/" + casa, { cookie: ale.cookie })).body.group.deletedAt).toBeNull();
  });

  it.each([false, true])("exclui e permite restaurar grupo sem lançamentos, com convidados = %s", async (comOutros) => {
    const cookie = ale.cookie;
    const res = await call("POST", "/api/groups", { cookie, body: { name: "Teste", memberIds: comOutros ? [bia.id, caio.id] : [] } });
    const id = res.body.group.id;
    const path = "/api/groups/" + id;
    expect(res.body.group.hasActivity).toBe(false);
    if (!comOutros) expect((await call("DELETE", path + "/members/" + ale.id, { cookie })).status).toBe(409);
    await call("POST", path + "/invite-link", { cookie });
    expect((await call("DELETE", path, { cookie })).status).toBe(200);
    const lista = await call("GET", "/api/groups", { cookie: ale.cookie });
    expect(lista.body.groups.map((g: any) => g.id)).not.toContain(id);
    expect(lista.body.deleted.map((g: any) => g.id)).toContain(id);
    const lancar = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: despesa({ groupId: id, paid: { [ale.id]: 9000 }, split: { type: "equal", userIds: [ale.id] } }),
    });
    expect(lancar.status).toBe(410);
    const restored = await call("POST", path + "/restore", { cookie });
    expect(restored.body.group).toMatchObject({ deletedAt: null, inviteCode: null, memberCount: comOutros ? 3 : 1 });
  });

  it("preserva o grupo quitado, cancela só o convite de quem sai e limpa a divisão padrão inválida", async () => {
    const cookie = ale.cookie;
    const { id } = (await call("POST", "/api/groups", { cookie, body: { name: "Passeio", memberIds: [bia.id] } })).body.group;
    const path = "/api/groups/" + id;
    const invite = await call("POST", path + "/personal-invites", { cookie, body: { name: "Leo", phone: "11995620017" } });
    const leo = invite.body.person.id;
    const token = invite.body.url.split("/").pop();
    const split = { type: "equal", userIds: [ale.id, leo] };
    const edit = await call("PATCH", path, { cookie, body: { defaultSplit: split, version: 1 } });
    expect(edit.body.group.defaultSplit).toEqual(split);
    const exp = await call("POST", "/api/expenses", { cookie, body:
      despesa({ groupId: id, paid: { [ale.id]: 9000 }, split: { type: "equal", userIds: [bia.id] } }) });
    expect(exp.status).toBe(200);
    const pay = await call("POST", "/api/payments", { cookie: ale.cookie,
      body: { guid: guid(), groupId: id, fromUserId: bia.id, toUserId: ale.id, amountMinor: 9000, currencyCode: "BRL", date: HOJE } });
    expect(pay.status).toBe(200);
    expect((await call("DELETE", path, { cookie })).status).toBe(409);
    const group = (await call("GET", path, { cookie })).body.group;
    expect(group).toMatchObject({ hasActivity: true, debts: [], pendingInviteIds: [leo] });
    expect((await call("DELETE", path + "/members/" + ale.id, { cookie })).status).toBe(409);
    const removed = await call("DELETE", path + "/members/" + leo, { cookie });
    expect(removed.body.group).toMatchObject({ defaultSplit: null, memberCount: 2, pendingInviteIds: [], deletedAt: null });
    expect((await call("GET", "/api/friends/" + leo, { cookie })).body.person.registrationStatus).toBe("dummy");
    expect((await call("POST", "/api/invites/" + token + "/accept", { body: {} })).status).toBe(410);
  });

  it("lançamento excluído não impede a remoção e não volta sem os participantes", async () => {
    const cookie = ale.cookie;
    const { id } = (await call("POST", "/api/groups", { cookie, body: { name: "Piquenique", memberIds: [bia.id] } })).body.group;
    const exp = await call("POST", "/api/expenses", { cookie, body:
      despesa({ groupId: id, paid: { [ale.id]: 9000 }, split: { type: "equal", userIds: [bia.id] } }) });
    const path = "/api/expenses/" + exp.body.expense.id;
    expect((await call("DELETE", path, { cookie })).status).toBe(200);
    expect((await call("DELETE", "/api/groups/" + id + "/members/" + bia.id, { cookie })).status).toBe(200);
    expect((await call("POST", path + "/restore", { cookie })).status).toBe(400);
    expect((await call("DELETE", "/api/groups/" + id, { cookie })).status).toBe(200);
    expect((await call("POST", path + "/restore", { cookie })).status).toBe(410);
  });
});

describe("despesa entre amigos, fora de grupo", () => {
  it("soma com o saldo de grupo, e a página do amigo abre por contexto", async () => {
    const res = await call("POST", "/api/expenses", {
      cookie: caio.cookie,
      body: despesa({ description: "Cinema", costMinor: 6000, paid: { [caio.id]: 6000 }, split: { type: "equal", userIds: [ale.id, caio.id] } }),
    });
    expect(res.status).toBe(200);
    // no grupo Caio deve 40,00 a Alê; fora de grupo Alê deve 30,00 a Caio
    expect(await saldoCom(ale.cookie, caio.id)).toEqual([{ currency: "BRL", amountMinor: 1000 }]);
    const det = await call("GET", "/api/friends/" + caio.id, { cookie: ale.cookie });
    expect(det.status).toBe(200);
    expect(det.body.balances).toEqual([{ currency: "BRL", amountMinor: 1000 }]);
    const contextos = Object.fromEntries(det.body.contexts.map((c: any) => [c.groupName ?? "fora", c.balances[0].amountMinor]));
    expect(contextos).toEqual({ fora: -3000, "Casa da praia": 4000 });
    const comum = await call("GET", "/api/expenses?friendId=" + caio.id, { cookie: ale.cookie });
    expect(comum.body.expenses.map((e: any) => e.description)).toContain("Cinema");
  });

  it("moedas diferentes não se misturam", async () => {
    await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: despesa({ description: "Jantar em Miami", costMinor: 5000, currencyCode: "USD", paid: { [ale.id]: 5000 }, split: { type: "equal", userIds: [ale.id, caio.id] } }),
    });
    expect(await saldoCom(ale.cookie, caio.id)).toEqual([
      { currency: "BRL", amountMinor: 1000 },
      { currency: "USD", amountMinor: 2500 },
    ]);
  });

  it("placeholder sem conta entra na despesa normalmente", async () => {
    const res = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: despesa({ description: "Remédio", costMinor: 4000, paid: { [ale.id]: 4000 }, split: { type: "equal", userIds: [ale.id, voId] } }),
    });
    expect(res.status).toBe(200);
    expect(await saldoCom(ale.cookie, voId)).toEqual([{ currency: "BRL", amountMinor: 2000 }]);
  });

  it("precisa de quem lança, de duas pessoas e de amizade", async () => {
    const semMim = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: despesa({ paid: { [bia.id]: 9000 }, split: { type: "equal", userIds: [bia.id, caio.id] } }),
    });
    expect(semMim.status).toBe(400);
    const sozinho = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: despesa({ paid: { [ale.id]: 9000 }, split: { type: "equal", userIds: [ale.id] } }),
    });
    expect(sozinho.status).toBe(400);
    const naoAmigo = await call("POST", "/api/expenses", {
      cookie: bia.cookie,
      body: despesa({ paid: { [bia.id]: 9000 }, split: { type: "equal", userIds: [bia.id, duda.id] } }),
    });
    expect(naoAmigo.status).toBe(400);
  });

  it("quem não participa não vê a despesa nem o amigo", async () => {
    const mine = await call("GET", "/api/expenses", { cookie: ale.cookie });
    const cinema = mine.body.expenses.find((e: any) => e.description === "Cinema");
    expect((await call("GET", "/api/expenses/" + cinema.id, { cookie: bia.cookie })).status).toBe(404);
    expect((await call("DELETE", "/api/expenses/" + cinema.id, { cookie: duda.cookie })).status).toBe(404);
    expect((await call("GET", "/api/friends/" + caio.id, { cookie: duda.cookie })).status).toBe(404);
    expect((await call("GET", "/api/balances")).status).toBe(401);
  });

  it("recusa identificador com prefixo reservado do servidor", async () => {
    const base = { paid: { [ale.id]: 9000 }, split: { type: "equal", userIds: [ale.id, bia.id] } };
    for (const g of ["ao-vivo-abcdefgh", "rec-abcdefgh-2026-11-30", "acerto-abcdefgh", "com espaço 123"]) {
      const res = await call("POST", "/api/expenses", { cookie: ale.cookie, body: { ...despesa(base), guid: g } });
      expect(res.status, g).toBe(400);
    }
  });

  it("recusa data, moeda e valor inválidos", async () => {
    const base = { paid: { [ale.id]: 9000 }, split: { type: "equal", userIds: [ale.id, bia.id] } };
    for (const bad of [{ date: "2026-02-30" }, { date: "30/11/2026" }, { currencyCode: "XXX" }, { costMinor: 0 }, { costMinor: 12.5 }, { description: "   " }]) {
      const res = await call("POST", "/api/expenses", { cookie: ale.cookie, body: despesa({ ...base, ...bad }) });
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
  });
});

describe("simplificação de dívidas no grupo", () => {
  it("desconta o repasse intermediário e atualiza os centavos após acerto parcial", async () => {
    const cookie = ale.cookie;
    const g = await call("POST", "/api/groups", { cookie, body: { name: "Passeio", groupType: "trip", memberIds: [bia.id, caio.id] } });
    const groupId = g.body.group.id;
    const debts = async () => (await call("GET", "/api/groups/" + groupId, { cookie: bia.cookie })).body.group.debts;
    for (const [from, to, amount] of [[caio.id, ale.id, 1001], [caio.id, bia.id, 5001], [ale.id, bia.id, 4001]] as const) {
      const res = await call("POST", "/api/expenses", { cookie, body: despesa({
        groupId, costMinor: amount, paid: { [to]: amount }, split: { type: "exact", amounts: { [from]: amount } },
      }) });
      expect(res.status).toBe(200);
    }
    const remaining = (amount: number) => [
      { from: caio.id, to: bia.id, amount: 6002, currency: "BRL" },
      { from: ale.id, to: bia.id, amount, currency: "BRL" },
    ];
    expect(await debts()).toEqual(remaining(3000));
    for (const [fromUserId, amountMinor] of [[ale.id, 1000], [ale.id, 2000], [caio.id, 6002]] as const) {
      const pay = await call("POST", "/api/payments", { cookie: bia.cookie,
        body: { guid: guid(), groupId, fromUserId, toUserId: bia.id, amountMinor, currencyCode: "BRL", date: HOJE } });
      expect(pay.status).toBe(200);
      if (amountMinor === 1000) expect(await debts()).toEqual(remaining(2000));
    }
    expect(await debts()).toEqual([]);
  });

  it("simplifica por padrão e permite voltar à divisão por pares", async () => {
    const g = await call("POST", "/api/groups", { cookie: ale.cookie, body: { name: "Viagem", groupType: "trip", memberIds: [bia.id, caio.id] } });
    const gid = g.body.group.id;
    // Bia deve 100 a Alê; Caio deve 100 a Bia
    await call("POST", "/api/expenses", { cookie: ale.cookie, body: despesa({ groupId: gid, costMinor: 10000, paid: { [ale.id]: 10000 }, split: { type: "exact", amounts: { [bia.id]: 10000 } } }) });
    await call("POST", "/api/expenses", { cookie: bia.cookie, body: despesa({ groupId: gid, costMinor: 10000, paid: { [bia.id]: 10000 }, split: { type: "exact", amounts: { [caio.id]: 10000 } } }) });

    const antes = (await call("GET", "/api/groups/" + gid, { cookie: ale.cookie })).body.group;
    expect(antes.debts).toEqual([{ from: caio.id, to: ale.id, amount: 10000, currency: "BRL" }]);
    const direto = await call("PATCH", "/api/groups/" + gid, { cookie: ale.cookie, body: { simplifyByDefault: false, version: antes.version } });
    expect(direto.body.group.debts).toHaveLength(1);
    expect((await call("GET", "/api/groups/"+gid,{cookie:bia.cookie})).body.group.debts).toHaveLength(2);

    const ligado = await call("PATCH", "/api/groups/" + gid, { cookie: ale.cookie, body: { simplifyByDefault: true, version: direto.body.group.version } });
    expect(ligado.body.group.debts).toEqual([{ from: caio.id, to: ale.id, amount: 10000, currency: "BRL" }]);
    // o saldo entre amigos passa a refletir a dívida simplificada daquele grupo
    const det = await call("GET", "/api/friends/" + caio.id, { cookie: ale.cookie });
    const viagem = det.body.contexts.find((c: any) => c.groupName === "Viagem");
    expect(viagem.balances).toEqual([{ currency: "BRL", amountMinor: 10000 }]);
    const comBia = await call("GET", "/api/friends/" + bia.id, { cookie: ale.cookie });
    expect(comBia.body.contexts.find((c: any) => c.groupName === "Viagem")).toBeUndefined();
  });
});

describe("sair do grupo com contas abertas par a par", () => {
  it("a saída preserva o livro e encerra o acesso ao grupo", async () => {
    const g = (await call("POST", "/api/groups", { cookie: ale.cookie, body: { name: "Triângulo", memberIds: [bia.id, caio.id] } })).body.group.id;
    // Bia deve 50 a Alê; Caio deve 50 a Bia: o líquido de Bia é zero, mas ela está nas duas dívidas
    await call("POST", "/api/expenses", { cookie: ale.cookie, body: despesa({ groupId: g, costMinor: 5000, paid: { [ale.id]: 5000 }, split: { type: "exact", amounts: { [bia.id]: 5000 } } }) });
    await call("POST", "/api/expenses", { cookie: bia.cookie, body: despesa({ groupId: g, costMinor: 5000, paid: { [bia.id]: 5000 }, split: { type: "exact", amounts: { [caio.id]: 5000 } } }) });
    const sair = await call("DELETE", "/api/groups/" + g + "/members/" + bia.id, { cookie: bia.cookie });
    expect(sair.status).toBe(200);
    expect((await call("GET","/api/groups/"+g,{cookie:bia.cookie})).status).toBe(404);
  });
});

describe("acertar tudo ao mesmo tempo", () => {
  it("dois toques simultâneos não invertem o saldo", async () => {
    const eva = await addAndJoin(ale.cookie, { name: "Eva", phone: "11987650130" });
    await call("POST", "/api/expenses", { cookie: ale.cookie, body: despesa({ costMinor: 8000, paid: { [ale.id]: 8000 }, split: { type: "equal", userIds: [ale.id, eva.id] } }) });
    const [a, b] = await Promise.all([
      call("POST", "/api/payments/settle-all", { cookie: ale.cookie, body: { friendId: eva.id, date: HOJE } }),
      call("POST", "/api/payments/settle-all", { cookie: eva.cookie, body: { friendId: ale.id, date: HOJE } }),
    ]);
    expect([a.status, b.status].every((s) => s === 200 || s === 400)).toBe(true);
    expect((await call("GET", "/api/friends/" + eva.id, { cookie: ale.cookie })).body.balances).toEqual([]);
    const acertos = (await call("GET", "/api/expenses?friendId=" + eva.id, { cookie: ale.cookie })).body.expenses.filter((e: any) => e.isPayment);
    expect(acertos).toHaveLength(1);
  });
});
