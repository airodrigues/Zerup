import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { runRecurrences, todayInBrazil } from "../../src/worker/lib/recurrence";
import { addAndJoin, call, ORIGIN, ownerCookie } from "./helpers";

let ale: { id: string; cookie: string };
let bia: { id: string; cookie: string };
let duda: { id: string; cookie: string };
let casa: string;
let seq = 0;
const guid = () => `guid-extras-${++seq}-${Math.random().toString(36).slice(2)}`;

const lancar = (cookie: string, body: Record<string, unknown>) =>
  call("POST", "/api/expenses", { cookie, body: { guid: guid(), currencyCode: "BRL", ...body } });

const bruto = (method: string, path: string, cookie: string, init: { body?: BodyInit; type?: string } = {}) =>
  exports.default.fetch(
    new Request(ORIGIN + path, {
      method,
      headers: { cookie, origin: ORIGIN, ...(init.type ? { "content-type": init.type } : {}) },
      body: init.body,
    }),
  );

beforeAll(async () => {
  const cookie = await ownerCookie();
  ale = { id: (await call("GET", "/api/me", { cookie })).body.user.id, cookie };
  bia = await addAndJoin(cookie, { name: "Bia", phone: "21998760402" });
  duda = await addAndJoin(cookie, { name: "Duda", phone: "41987650405" });
  casa = (await call("POST", "/api/groups", { cookie, body: { name: "Casa; da \"praia\"", memberIds: [bia.id] } })).body.group.id;
});

describe("despesa recorrente", () => {
  let aluguel: string;

  it("guarda o intervalo e agenda a próxima data, encostando no fim do mês", async () => {
    const res = await lancar(ale.cookie, {
      groupId: casa,
      description: "Aluguel",
      costMinor: 200000,
      date: "2030-10-31",
      repeatInterval: "monthly",
      paid: { [ale.id]: 200000 },
      split: { type: "equal", userIds: [ale.id, bia.id] },
    });
    expect(res.status).toBe(200);
    aluguel = res.body.expense.id;
    expect(res.body.expense).toMatchObject({ repeatInterval: "monthly", nextRepeatDate: "2030-11-30", repeatOf: null });
  });

  it("gera todas as vencidas, uma vez só, e rodar de novo não duplica", async () => {
    expect(await runRecurrences(env, "2030-11-29")).toBe(0);
    expect(await runRecurrences(env, "2031-01-02")).toBe(2);
    expect(await runRecurrences(env, "2031-01-02")).toBe(0);

    const lista = (await call("GET", "/api/expenses?groupId=" + casa, { cookie: bia.cookie })).body.expenses.filter((e: any) => e.description === "Aluguel");
    expect(lista.map((e: any) => e.date).sort()).toEqual(["2030-10-31", "2030-11-30", "2030-12-31"]);
    const copia = lista.find((e: any) => e.date === "2030-12-31");
    expect(copia).toMatchObject({ repeatOf: aluguel, repeatInterval: "never", costMinor: 200000 });
    expect(copia.shares.find((s: any) => s.userId === bia.id).owedMinor).toBe(100000);

    const original = (await call("GET", "/api/expenses/" + aluguel, { cookie: ale.cookie })).body.expense;
    expect(original.nextRepeatDate).toBe("2031-01-31");
    // três aluguéis de 2.000 divididos por dois
    const saldo = (await call("GET", "/api/friends/" + bia.id, { cookie: ale.cookie })).body.balances;
    expect(saldo).toEqual([{ currency: "BRL", amountMinor: 300000 }]);
  });

  it("editar sem falar de repetição mantém; desligar tira a próxima data; excluída para de gerar", async () => {
    const e = (await call("GET", "/api/expenses/" + aluguel, { cookie: ale.cookie })).body.expense;
    const corpo = { guid: e.guid, description: "Aluguel", costMinor: 200000, currencyCode: "BRL", date: "2030-10-31", paid: { [ale.id]: 200000 }, split: { type: "equal", userIds: [ale.id, bia.id] } };
    const mantem = await call("PUT", "/api/expenses/" + aluguel, { cookie: ale.cookie, body: { ...corpo, version: e.version } });
    expect(mantem.body.expense).toMatchObject({ repeatInterval: "monthly", nextRepeatDate: "2031-01-31" });

    await call("DELETE", "/api/expenses/" + aluguel, { cookie: ale.cookie });
    expect(await runRecurrences(env, "2031-03-01")).toBe(0);
    const volta = await call("POST", "/api/expenses/" + aluguel + "/restore", { cookie: ale.cookie });

    const desliga = await call("PUT", "/api/expenses/" + aluguel, { cookie: ale.cookie, body: { ...corpo, repeatInterval: "never", version: volta.body.expense.version } });
    expect(desliga.body.expense).toMatchObject({ repeatInterval: "never", nextRepeatDate: null });
    expect(await runRecurrences(env, "2031-03-01")).toBe(0);
  });
});

describe("recorrência nunca preenche o passado", () => {
  it("despesa antiga com repetição ligada só agenda daqui para a frente", async () => {
    const hoje = todayInBrazil();
    const res = await lancar(ale.cookie, {
      description: "Academia",
      costMinor: 9000,
      date: "2020-01-31",
      repeatInterval: "monthly",
      paid: { [ale.id]: 9000 },
      split: { type: "equal", userIds: [ale.id, bia.id] },
    });
    expect(res.body.expense.nextRepeatDate > hoje).toBe(true);
    expect(await runRecurrences(env, hoje)).toBe(0);
    const copias = (await call("GET", "/api/expenses", { cookie: ale.cookie })).body.expenses.filter((e: any) => e.description === "Academia");
    expect(copias).toHaveLength(1);
  });

  it("trocar o intervalo ou a data de uma recorrente não gera as ocorrências atrasadas do novo ritmo", async () => {
    const hoje = todayInBrazil();
    const e = (await call("GET", "/api/expenses", { cookie: ale.cookie })).body.expenses.find((x: any) => x.description === "Academia");
    const corpo = { guid: e.guid, description: "Academia", costMinor: 9000, currencyCode: "BRL", paid: { [ale.id]: 9000 }, split: { type: "equal", userIds: [ale.id, bia.id] } };

    const semanal = await call("PUT", "/api/expenses/" + e.id, { cookie: ale.cookie, body: { ...corpo, date: "2020-01-31", repeatInterval: "weekly", version: e.version } });
    expect(semanal.status).toBe(200);
    expect(semanal.body.expense.nextRepeatDate > hoje).toBe(true);

    const outroDia = await call("PUT", "/api/expenses/" + e.id, { cookie: ale.cookie, body: { ...corpo, date: "2020-01-10", repeatInterval: "weekly", version: semanal.body.expense.version } });
    expect(outroDia.body.expense.nextRepeatDate > hoje).toBe(true);

    expect(await runRecurrences(env, hoje)).toBe(0);
    await call("DELETE", "/api/expenses/" + e.id, { cookie: ale.cookie });
  });
});

describe("exportar planilha", () => {
  it("grupo: uma linha por despesa, colunas por pessoa e saldo no fim", async () => {
    await lancar(bia.cookie, { groupId: casa, description: 'Pizza; "grande"', costMinor: 9001, date: "2026-11-30", paid: { [bia.id]: 9001 }, split: { type: "equal", userIds: [ale.id, bia.id] } });
    const res = await bruto("GET", "/api/groups/" + casa + "/export.csv", ale.cookie);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("content-disposition")).toContain("zerup-casa-da-praia.csv");
    // o BOM vai nos bytes (é ele que faz o Excel ler os acentos); text() o descarta ao decodificar
    const bytes = new Uint8Array(await res.clone().arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const csv = await res.text();
    expect(csv.startsWith("Data;Descrição;Categoria;Moeda;Valor;Alê;Bia\r\n")).toBe(true);
    // descrição com separador e aspas continua numa célula só
    // 90,01 por dois: um fica com 45,01 e o outro com 45,00, conforme a ordem dos ids
    expect(csv).toMatch(/2026-11-30;"Pizza; ""grande""";Geral;BRL;90,01;-45(,01)?;45(,01)?\r\n/);
    const ultima = csv.trim().split("\r\n").pop()!;
    expect(ultima.startsWith(";Saldo;;BRL;;")).toBe(true);
  });

  it("amigo: só as despesas em comum; quem não é amigo recebe 404", async () => {
    const res = await bruto("GET", "/api/friends/" + bia.id + "/export.csv", ale.cookie);
    const csv = await res.text();
    expect(csv.split("\r\n")[0]).toBe("Data;Descrição;Categoria;Grupo;Moeda;Valor;Alê;Bia");
    expect(csv).toContain("Aluguel");
    expect((await bruto("GET", "/api/friends/" + bia.id + "/export.csv", duda.cookie)).status).toBe(404);
    expect((await bruto("GET", "/api/groups/" + casa + "/export.csv", duda.cookie)).status).toBe(404);
  });
});

describe("totais do grupo", () => {
  it("soma por categoria, mês e pessoa, sem contar acertos", async () => {
    await call("POST", "/api/payments", { cookie: bia.cookie, body: { guid: guid(), groupId: casa, fromUserId: bia.id, toUserId: ale.id, amountMinor: 1000, currencyCode: "BRL", date: "2026-11-30" } });
    const res = await call("GET", "/api/groups/" + casa + "/totals", { cookie: bia.cookie });
    expect(res.status).toBe(200);
    const brl = res.body.currencies.find((c: any) => c.currency === "BRL");
    expect(brl.totalMinor).toBe(3 * 200000 + 9001);
    expect(brl.byDay.reduce((sum: number, d: any) => sum + d.amountMinor, 0)).toBe(brl.totalMinor);
    const date = brl.byDay.find((d: any) => d.date.startsWith("2030-10")).date;
    const filtered = await call("GET", "/api/expenses?groupId=" + casa + "&date=" + date, { cookie: bia.cookie });
    expect(filtered.body.expenses.map((e: any) => e.date)).toEqual([date]);
    expect(brl.byMonth.map((m: any) => m.month)).toEqual(["2026-11", "2030-10", "2030-11", "2030-12"]);
    expect(brl.byCategory[0]).toEqual({ categoryId: "geral", amountMinor: 609001 });
    const somaDevido = brl.byPerson.reduce((s: number, p: any) => s + p.owedMinor, 0);
    expect(somaDevido).toBe(brl.totalMinor);
    const somaDiaPessoa = brl.byDayPerson.reduce((s: number, d: any) => s + d.amountMinor, 0);
    expect(somaDiaPessoa).toBe(brl.totalMinor);
    expect(brl.byDayPerson.find((d: any) => d.date === "2026-11-30" && d.userId === bia.id)?.amountMinor).toBe(9001);
    expect((await call("GET", "/api/groups/" + casa + "/totals", { cookie: duda.cookie })).status).toBe(404);
  });
});

describe("foto do recibo", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  let id: string;

  it("anexa, devolve só a quem vê a despesa e remove", async () => {
    id = (await lancar(ale.cookie, { groupId: casa, description: "Farmácia", costMinor: 5000, date: "2026-11-30", paid: { [ale.id]: 5000 }, split: { type: "equal", userIds: [ale.id, bia.id] } })).body.expense.id;
    expect((await bruto("GET", "/api/expenses/" + id + "/receipt", ale.cookie)).status).toBe(404);

    const put = await bruto("PUT", "/api/expenses/" + id + "/receipt", ale.cookie, { body: png, type: "image/png" });
    expect(put.status).toBe(200);
    expect((await call("GET", "/api/expenses/" + id, { cookie: bia.cookie })).body.expense.hasReceipt).toBe(true);

    const get = await bruto("GET", "/api/expenses/" + id + "/receipt", bia.cookie);
    expect(get.status).toBe(200);
    expect(get.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await get.arrayBuffer())).toEqual(png);

    expect((await bruto("GET", "/api/expenses/" + id + "/receipt", duda.cookie)).status).toBe(404);
    expect((await bruto("PUT", "/api/expenses/" + id + "/receipt", duda.cookie, { body: png, type: "image/png" })).status).toBe(404);

    expect((await bruto("DELETE", "/api/expenses/" + id + "/receipt", bia.cookie)).status).toBe(200);
    expect((await call("GET", "/api/expenses/" + id, { cookie: ale.cookie })).body.expense.hasReceipt).toBe(false);
  });

  it("recusa o que não é imagem, o que é grande demais e o vazio", async () => {
    expect((await bruto("PUT", "/api/expenses/" + id + "/receipt", ale.cookie, { body: "<script>", type: "text/html" })).status).toBe(400);
    expect((await bruto("PUT", "/api/expenses/" + id + "/receipt", ale.cookie, { body: "x", type: "image/svg+xml" })).status).toBe(400);
    expect((await bruto("PUT", "/api/expenses/" + id + "/receipt", ale.cookie, { body: new Uint8Array(0), type: "image/png" })).status).toBe(400);
    const grande = new Uint8Array(5 * 1024 * 1024 + 1);
    expect((await bruto("PUT", "/api/expenses/" + id + "/receipt", ale.cookie, { body: grande, type: "image/jpeg" })).status).toBe(400);
  });
});

describe("lembrete no app", () => {
  it("chega como novidade para a pessoa; só entre amigos", async () => {
    await call("POST", "/api/activity/read", { cookie: bia.cookie });
    expect((await call("POST", "/api/friends/" + bia.id + "/remind", { cookie: ale.cookie })).status).toBe(200);
    const feed = await call("GET", "/api/activity", { cookie: bia.cookie });
    expect(feed.body.unread).toBe(1);
    expect(feed.body.items[0]).toMatchObject({ kind: "reminder", actor: { name: "Alê" } });
    expect((await call("POST", "/api/friends/" + bia.id + "/remind", { cookie: duda.cookie })).status).toBe(404);
  });
});

describe("leitura de recibo", () => {
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

  it("devolve a sugestão conferida, sem gravar nada", async () => {
    const antes = await env.DB.prepare("SELECT COUNT(*) AS n FROM expenses").first<{ n: number }>();
    const res = await bruto("POST", "/api/receipts/scan", ale.cookie, { body: jpg, type: "image/jpeg" });
    expect(res.status).toBe(200);
    const { suggestion } = (await res.json()) as any;
    expect(suggestion).toEqual({
      merchant: "Padaria Central",
      date: "2026-11-28",
      totalMinor: 2550,
      items: [
        { name: "Pão", amountMinor: 1000 },
        { name: "Café", amountMinor: 1550 },
      ],
      adjustments: [],
      warnings: [],
    });
    const depois = await env.DB.prepare("SELECT COUNT(*) AS n FROM expenses").first<{ n: number }>();
    expect(depois!.n).toBe(antes!.n);
  });

  it("exige sessão e recusa o que não é foto", async () => {
    const semSessao = await exports.default.fetch(new Request(ORIGIN + "/api/receipts/scan", { method: "POST", headers: { "content-type": "image/jpeg", origin: ORIGIN }, body: jpg }));
    expect(semSessao.status).toBe(401);
    expect((await bruto("POST", "/api/receipts/scan", ale.cookie, { body: "texto", type: "text/plain" })).status).toBe(400);
    expect((await bruto("POST", "/api/receipts/scan", ale.cookie, { body: new Uint8Array(0), type: "image/png" })).status).toBe(400);
    expect((await bruto("POST", "/api/receipts/scan", ale.cookie, { body: new Uint8Array(5 * 1024 * 1024 + 1), type: "image/jpeg" })).status).toBe(400);
  });
});
