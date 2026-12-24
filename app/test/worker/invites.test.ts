import { describe, expect, it } from "vitest";
import { addAndJoin, call, db, ownerCookie, PASSWORD, register, saveAccess } from "./helpers";

const tokenOf = (url: string) => url.split("/").pop()!;
const accept = (token: string, body: object) => call("POST", "/api/invites/" + token + "/accept", { body });

describe("pessoas", () => {
  it("adicionar cria um placeholder amigo de quem adicionou", async () => {
    const cookie = await ownerCookie();
    const res = await call("POST", "/api/people", { cookie, body: { name: "Bia", phone: "(21) 99876-0002" } });
    expect(res.status).toBe(200);
    expect(res.body.created).toBe(true);
    expect(res.body.person).toMatchObject({ name: "Bia", phone: null, registrationStatus: "dummy" });
    const list = await call("GET", "/api/people", { cookie });
    expect(list.body.people.map((p: any) => p.name)).toContain("Bia");
  });

  it("o mesmo celular em outro formato reaproveita a pessoa", async () => {
    const cookie = await ownerCookie();
    const res = await call("POST", "/api/people", { cookie, body: { name: "Beatriz", phone: "021 9 9876 0002" } });
    expect(res.status).toBe(200);
    expect(res.body.created).toBe(false);
    expect(res.body.person.name).toBe("Bia");
    const count = await db().prepare("SELECT COUNT(*) AS n FROM users WHERE phone = '+5521998760002'").first<{ n: number }>();
    expect(count!.n).toBe(1);
    const list = await call("GET", "/api/people", { cookie });
    expect(list.body.people.filter((p: any) => p.id === res.body.person.id)).toHaveLength(1);
  });

  it("aceita pessoa só com nome, mais de uma vez", async () => {
    const cookie = await ownerCookie();
    const a = await call("POST", "/api/people", { cookie, body: { name: "Vó" } });
    const b = await call("POST", "/api/people", { cookie, body: { name: "Vô" } });
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body.person.phone).toBeNull();
    expect(a.body.person.id).not.toBe(b.body.person.id);
  });

  it("recusa celular inválido e o próprio número", async () => {
    const cookie = await ownerCookie();
    expect((await call("POST", "/api/people", { cookie, body: { name: "X", phone: "123" } })).status).toBe(400);
    expect((await call("POST", "/api/people", { cookie, body: { name: "Eu", phone: "11987650001" } })).status).toBe(400);
    expect((await call("POST", "/api/people", { cookie, body: { name: "  ", phone: "11987650003" } })).status).toBe(400);
  });

  it("exige sessão", async () => {
    expect((await call("GET", "/api/people")).status).toBe(401);
    expect((await call("POST", "/api/people", { body: { name: "Z" } })).status).toBe(401);
  });
});

describe("convite", () => {
  it("gera link e endereço do WhatsApp para o número da pessoa", async () => {
    const cookie = await ownerCookie();
    const added = await call("POST", "/api/people", { cookie, body: { name: "Caio", phone: "31987650004" } });
    const inv = await call("POST", "/api/people/" + added.body.person.id + "/invite", { cookie });
    expect(inv.status).toBe(200);
    expect(inv.body.kind).toBe("invite");
    expect(inv.body.url).toMatch(/^https:\/\/zerup\.test\/convite\/[A-Za-z0-9_-]{20,}$/);
    expect(inv.body.whatsappUrl).toMatch(/^https:\/\/wa\.me\/5531987650004\?text=/);
    expect(decodeURIComponent(inv.body.whatsappUrl)).toContain(inv.body.url);
  });

  it("quem abre o link vê nome e celular mascarado, e ao aceitar entra na mesma conta", async () => {
    const cookie = await ownerCookie();
    const added = await call("POST", "/api/people", { cookie, body: { name: "Duda", phone: "41987650005" } });
    const id = added.body.person.id;
    const inv = await call("POST", "/api/people/" + id + "/invite", { cookie });
    const token = tokenOf(inv.body.url);

    const info = await call("GET", "/api/invites/" + token);
    expect(info.status).toBe(200);
    expect(info.body).toMatchObject({ name: "Duda", kind: "invite", inviterName: "Alê" });
    expect(info.body.phoneMasked).toBe("(41) 9••••-0005");

    const acc = await accept(token, {});
    expect(acc.status).toBe(200);
    const email = await saveAccess(acc.cookie!, "6302");
    const me = await call("GET", "/api/me", { cookie: acc.cookie });
    expect(me.body.user).toMatchObject({ id, name: "Duda", email, phone: null });

    const login = await call("POST", "/api/auth/login", { body: { phone: email, password: "6302" } });
    expect(login.status).toBe(200);
  });

  it("link usado não vale de novo", async () => {
    const cookie = await ownerCookie();
    const added = await call("POST", "/api/people", { cookie, body: { name: "Edu", phone: "51987650006" } });
    const inv = await call("POST", "/api/people/" + added.body.person.id + "/invite", { cookie });
    const token = tokenOf(inv.body.url);
    expect((await accept(token, {})).status).toBe(200);
    const again = await accept(token, {});
    expect(again.status).toBe(410);
    expect(again.cookie).toBeNull();
    expect((await call("GET", "/api/invites/" + token)).status).toBe(410);
  });

  it("link vencido é recusado", async () => {
    const cookie = await ownerCookie();
    const added = await call("POST", "/api/people", { cookie, body: { name: "Fê", phone: "61987650007" } });
    const inv = await call("POST", "/api/people/" + added.body.person.id + "/invite", { cookie });
    const token = tokenOf(inv.body.url);
    await db().prepare("UPDATE invites SET expires_at = 1 WHERE used_at IS NULL").run();
    const acc = await accept(token, {});
    expect(acc.status).toBe(410);
    expect(acc.cookie).toBeNull();
  });

  it("link desconhecido é 404", async () => {
    expect((await call("GET", "/api/invites/naoexiste")).status).toBe(404);
  });

  it("pessoa sem celular pode ser convidada", async () => {
    const cookie = await ownerCookie();
    const added = await call("POST", "/api/people", { cookie, body: { name: "Sem número" } });
    const inv = await call("POST", "/api/people/" + added.body.person.id + "/invite", { cookie });
    expect(inv.status).toBe(200);
  });

  it("não se convida quem não é seu amigo", async () => {
    const owner = await ownerCookie();
    const hugo = await addAndJoin(owner, { name: "Hugo", phone: "81987650009" });
    const solo = await call("POST", "/api/people", { cookie: owner, body: { name: "Íris", phone: "85987650010" } });
    const res = await call("POST", "/api/people/" + solo.body.person.id + "/invite", { cookie: hugo.cookie });
    expect(res.status).toBe(404);
  });
});

describe("recuperação pessoal", () => {
  it("o criador do contato não emite links de recuperação", async () => {
    const cookie = await ownerCookie();
    const friend = await addAndJoin(cookie,{name:"Dani", phone:"11987650155"});
    expect((await call("POST","/api/people/"+friend.id+"/recovery",{cookie})).status).toBe(404);
  });
});

describe("convite não pode ser gerado por quem só virou amigo", () => {
  it("um número conhecido por terceiro não revela o cadastro", async () => {
    const owner = await ownerCookie();
    const nina = await call("POST", "/api/people", { cookie: owner, body: { name: "Nina", phone: "11987650020" } });
    const oto = await addAndJoin(owner, { name: "Oto", phone: "11987650021" });

    const mesma = await call("POST", "/api/people", { cookie: oto.cookie, body: { name: "Nina", phone: "(11) 98765-0020" } });
    // a resposta é a de um contato novo, igual à de um número que ninguém usa
    expect(mesma.status).toBe(200);
    expect(mesma.body.created).toBe(true);
    expect(mesma.body.person.id).not.toBe(nina.body.person.id);
    const tentativa = await call("POST", "/api/people/" + nina.body.person.id + "/invite", { cookie: oto.cookie });
    expect(tentativa.status).toBe(404);
    expect(tentativa.body.url).toBeUndefined();

    // quem adicionou a pessoa continua podendo convidar
    const legitimo = await call("POST", "/api/people/" + nina.body.person.id + "/invite", { cookie: owner });
    expect(legitimo.status).toBe(200);
  });
});

describe("corrigir os dados de quem ainda não tem conta", () => {
  it("quem adicionou corrige nome e celular; convite mandado ao número antigo deixa de valer", async () => {
    const owner = await ownerCookie();
    const p = (await call("POST", "/api/people", { cookie: owner, body: { name: "Vo", phone: "11987650030" } })).body.person;
    const inv = await call("POST", "/api/people/" + p.id + "/invite", { cookie: owner });
    const token = tokenOf(inv.body.url);

    const ok = await call("PATCH", "/api/people/" + p.id, { cookie: owner, body: { name: "Vó Nena", phone: "(11) 98765-0031" } });
    expect(ok.status).toBe(200);
    expect(ok.body.person).toMatchObject({ id: p.id, name: "Vó Nena", phone: null });
    expect((await call("GET", "/api/invites/" + token)).status).toBe(410);

    const semFone = await call("PATCH", "/api/people/" + p.id, { cookie: owner, body: { phone: null } });
    expect(semFone.body.person.phone).toBeNull();
  });

  it("recusa celular de outra pessoa, celular inválido, quem não adicionou e conta já ativa", async () => {
    const owner = await ownerCookie();
    const a = (await call("POST", "/api/people", { cookie: owner, body: { name: "Rui", phone: "11987650032" } })).body.person;
    const b = (await call("POST", "/api/people", { cookie: owner, body: { name: "Sol", phone: "11987650033" } })).body.person;
    expect((await call("PATCH", "/api/people/" + a.id, { cookie: owner, body: { phone: "11987650033" } })).status).toBe(409);
    expect((await call("PATCH", "/api/people/" + a.id, { cookie: owner, body: { phone: "123" } })).status).toBe(400);
    expect((await call("PATCH", "/api/people/" + a.id, { cookie: owner, body: {} })).status).toBe(400);

    const tom = await addAndJoin(owner, { name: "Tom", phone: "11987650034" });
    await call("POST", "/api/people", { cookie: tom.cookie, body: { name: "Sol", phone: "11987650033" } });
    expect((await call("PATCH", "/api/people/" + b.id, { cookie: tom.cookie, body: { name: "Solange" } })).status).toBe(404);
    expect((await call("PATCH", "/api/people/" + tom.id, { cookie: owner, body: { name: "Tomás" } })).status).toBe(403);
  });
});

describe("o convite não entrega credenciais a terceiros", () => {
  const invited = async (name: string, phone: string) => {
    const owner = await ownerCookie();
    const { person } = (await call("POST", "/api/people", { cookie: owner, body: { name, phone } })).body;
    const url = (await call("POST", "/api/people/" + person.id + "/invite", { cookie: owner })).body.url;
    return { owner, person, token: tokenOf(url) };
  };

  it("o celular informado por quem convidou não vira credencial", async () => {
    const { token } = await invited("Otto", "51987650032");
    expect((await accept(token, {})).status).toBe(200);
    const login = await call("POST", "/api/auth/login", { body: { phone: "51987650032", password: PASSWORD } });
    expect(login.status).toBe(401);
  });

  it("terceiros não recebem novo acesso nem derrubam sessões", async () => {
    const owner = await ownerCookie();
    const paula = await addAndJoin(owner, { name: "Paula", phone: "51987650033", password: "6302" });
    const reset = await call("POST", "/api/people/" + paula.id + "/recovery", { cookie: owner });
    expect(reset.status).toBe(404);
    expect((await call("GET", "/api/me", { cookie: paula.cookie })).status).toBe(200);
    expect((await call("POST", "/api/auth/login", { body: { phone: paula.email, password: "6302" } })).status).toBe(200);
  });
});

describe("a agenda de cada pessoa é independente", () => {
  it("dois usuários cadastram e corrigem o mesmo celular sem se atrapalhar", async () => {
    const ana = await register("Ana");
    const bia = await register("Bia");
    const add = (cookie: string, phone: string) => call("POST", "/api/people", { cookie, body: { name: "João", phone } });
    const a = await add(ana.cookie, "11987650041");
    const b = await add(bia.cookie, "11987650041");
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(b.body.person.id).not.toBe(a.body.person.id);
    const outro = (await add(bia.cookie, "11987650042")).body.person.id;
    await add(ana.cookie, "11987650043");
    const edit = await call("PATCH", "/api/people/" + outro, { cookie: bia.cookie, body: { phone: "11987650043" } });
    expect(edit.status).toBe(200);
  });

  it("o contato não revela nem bloqueia o celular de uma conta", async () => {
    const owner = await ownerCookie();
    const ana = await register("Ana");
    const same = await call("POST", "/api/people", { cookie: ana.cookie, body: { name: "Alê", phone: "11987650001" } });
    expect(same.body).toMatchObject({ created: true });
    // a conta antiga continua entrando pelo próprio celular
    const login = await call("POST", "/api/auth/login", { body: { phone: "11987650001", password: "7391" } });
    expect(login.body.user.id).toBe((await call("GET", "/api/me", { cookie: owner })).body.user.id);
  });
});

describe("convite de amigo aceito por quem já tem conta", () => {
  async function scene() {
    const ana = await register("Ana");
    const bia = await register("Bia");
    const contact = (await call("POST", "/api/people", { cookie: ana.cookie, body: { name: "Bibi", phone: "11987650060" } })).body.person.id as string;
    const url = (await call("POST", "/api/people/" + contact + "/invite", { cookie: ana.cookie })).body.url;
    const spend = (ids: string[], extra: object = {}) => call("POST", "/api/expenses", { cookie: ana.cookie, body: {
      guid: crypto.randomUUID(), description: "Cinema", costMinor: 6000, currencyCode: "BRL", date: "2026-12-20",
      paid: { [ana.id]: 6000 }, split: { type: "equal", userIds: ids }, ...extra,
    } });
    const take = (cookie: string) => call("POST", "/api/invites/" + tokenOf(url) + "/accept", { cookie, body: {} });
    const friends = async (cookie: string) => (await call("GET", "/api/balances", { cookie })).body.friends;
    return { ana, bia, contact, token: tokenOf(url), spend, take, friends };
  }

  it("cria a amizade e leva as despesas do contato para a conta", async () => {
    const { ana, bia, contact, token, spend, take, friends } = await scene();
    const { expense } = (await spend([ana.id, contact])).body;
    const res = await take(bia.cookie);
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(bia.id);
    expect(await friends(bia.cookie)).toMatchObject([{ person: { id: ana.id }, balances: [{ currency: "BRL", amountMinor: -3000 }] }]);
    // para quem convidou, o contato provisório dá lugar à conta
    expect(await friends(ana.cookie)).toMatchObject([{ person: { id: bia.id, name: "Bia" }, balances: [{ currency: "BRL", amountMinor: 3000 }] }]);
    const seen = (await call("GET", "/api/expenses/" + expense.id, { cookie: bia.cookie })).body.expense;
    expect(seen.split.userIds.sort()).toEqual([ana.id, bia.id].sort());
    expect((await call("GET", "/api/invites/" + token)).status).toBe(410);
    expect((await take(bia.cookie)).status).toBe(410);
  });

  it("a repetição combinada com o contato continua na conta", async () => {
    const { ana, bia, contact, spend, take } = await scene();
    const { id } = (await spend([ana.id, contact], { repeatInterval: "monthly" })).body.expense;
    await take(bia.cookie);
    const { expense } = (await call("GET", "/api/expenses/" + id, { cookie: bia.cookie })).body;
    expect(expense.repeatInterval).toBe("monthly");
    expect(expense.shares.map((s: any) => s.userId)).toContain(bia.id);
  });

  it("quem convidou não aceita o próprio convite", async () => {
    const { ana, token, take } = await scene();
    expect((await take(ana.cookie)).status).toBe(409);
    expect((await call("GET", "/api/invites/" + token)).status).toBe(200);
  });

  it("não junta o contato a uma conta que já está na mesma despesa", async () => {
    const { ana, bia, contact, token, spend, take, friends } = await scene();
    const other = (await call("POST", "/api/people", { cookie: ana.cookie, body: { name: "Bia" } })).body.person.id;
    const link = tokenOf((await call("POST", "/api/people/" + other + "/invite", { cookie: ana.cookie })).body.url);
    expect((await call("POST", "/api/invites/" + link + "/accept", { cookie: bia.cookie, body: {} })).status).toBe(200);
    expect((await spend([ana.id, bia.id, contact])).status).toBe(200);
    const before = await friends(ana.cookie);
    expect((await take(bia.cookie)).status).toBe(409);
    expect(await friends(ana.cookie)).toEqual(before);
    expect((await call("GET", "/api/invites/" + token)).status).toBe(200);
  });

  it("um link repassado não refaz a amizade de quem foi removido", async () => {
    const { ana, bia, take, token } = await scene();
    const other = (await call("POST", "/api/people", { cookie: ana.cookie, body: { name: "Bia" } })).body.person.id;
    const link = tokenOf((await call("POST", "/api/people/" + other + "/invite", { cookie: ana.cookie })).body.url);
    expect((await call("POST", "/api/invites/" + link + "/accept", { cookie: bia.cookie, body: {} })).status).toBe(200);
    await call("DELETE", "/api/friends/" + bia.id, { cookie: ana.cookie });
    expect((await take(bia.cookie)).status).toBe(409);
    expect((await call("GET", "/api/invites/" + token)).status).toBe(200);
  });

  it("aceitar durante uma mesa ao vivo não impede fechar a conta", async () => {
    const { ana, bia, contact, take, friends } = await scene();
    const { state } = (await call("POST", "/api/live", { cookie: ana.cookie, body: { title: "Mesa", currencyCode: "BRL", date: "2026-12-20",
      payerId: ana.id, friendIds: [contact], items: [{ name: "Suco", amountMinor: 900 }] } })).body;
    await call("POST", "/api/live/" + state.id + "/claim", { cookie: ana.cookie, body: { itemId: state.items[0].id, userId: contact, on: true } });
    expect((await take(bia.cookie)).status).toBe(200);
    expect((await call("POST", "/api/live/" + state.id + "/close", { cookie: ana.cookie })).status).toBe(200);
    // a conta da mesa volta a aparecer no contato, que pode ser convidado de novo
    expect((await friends(ana.cookie)).find((f: any) => f.person.id === contact).balances).toEqual([{ currency: "BRL", amountMinor: 900 }]);
    expect((await call("POST", "/api/people/" + contact + "/invite", { cookie: ana.cookie })).status).toBe(200);
  });

  it("de duas contas ao mesmo tempo, só uma aceita", async () => {
    const { ana, bia, contact, spend, take, friends } = await scene();
    const caio = await register("Caio");
    await spend([ana.id, contact]);
    const statuses = (await Promise.all([take(bia.cookie), take(caio.cookie)])).map((r) => r.status).sort();
    expect(statuses).toEqual([200, 410]);
    expect(await friends(ana.cookie)).toHaveLength(1);
  });
});
