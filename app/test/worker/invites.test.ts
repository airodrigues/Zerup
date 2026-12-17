import { describe, expect, it } from "vitest";
import { addAndJoin, call, db, ownerCookie } from "./helpers";

const tokenOf = (url: string) => url.split("/").pop()!;

describe("pessoas", () => {
  it("adicionar cria um placeholder amigo de quem adicionou", async () => {
    const cookie = await ownerCookie();
    const res = await call("POST", "/api/people", { cookie, body: { name: "Bia", phone: "(21) 99876-0002" } });
    expect(res.status).toBe(200);
    expect(res.body.created).toBe(true);
    expect(res.body.person).toMatchObject({ name: "Bia", phone: "+5521998760002", registrationStatus: "dummy" });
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
    expect(list.body.people.filter((p: any) => p.phone === "+5521998760002")).toHaveLength(1);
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

    const acc = await call("POST", "/api/invites/" + token + "/accept", { body: { password: "minhasenha" } });
    expect(acc.status).toBe(200);
    const me = await call("GET", "/api/me", { cookie: acc.cookie });
    expect(me.body.user).toMatchObject({ id, name: "Duda", phone: "+5541987650005", isOwner: false });

    const login = await call("POST", "/api/auth/login", { body: { phone: "41987650005", password: "minhasenha" } });
    expect(login.status).toBe(200);
  });

  it("link usado não vale de novo", async () => {
    const cookie = await ownerCookie();
    const added = await call("POST", "/api/people", { cookie, body: { name: "Edu", phone: "51987650006" } });
    const inv = await call("POST", "/api/people/" + added.body.person.id + "/invite", { cookie });
    const token = tokenOf(inv.body.url);
    expect((await call("POST", "/api/invites/" + token + "/accept", { body: { password: "senha123" } })).status).toBe(200);
    const again = await call("POST", "/api/invites/" + token + "/accept", { body: { password: "outra123" } });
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
    const acc = await call("POST", "/api/invites/" + token + "/accept", { body: { password: "senha123" } });
    expect(acc.status).toBe(410);
    expect(acc.cookie).toBeNull();
  });

  it("link desconhecido é 404", async () => {
    expect((await call("GET", "/api/invites/naoexiste")).status).toBe(404);
  });

  it("senha curta é recusada e o link continua valendo", async () => {
    const cookie = await ownerCookie();
    const added = await call("POST", "/api/people", { cookie, body: { name: "Gui", phone: "71987650008" } });
    const inv = await call("POST", "/api/people/" + added.body.person.id + "/invite", { cookie });
    const token = tokenOf(inv.body.url);
    expect((await call("POST", "/api/invites/" + token + "/accept", { body: { password: "123" } })).status).toBe(400);
    expect((await call("POST", "/api/invites/" + token + "/accept", { body: { password: "123456" } })).status).toBe(200);
  });

  it("pessoa sem celular não pode ser convidada", async () => {
    const cookie = await ownerCookie();
    const added = await call("POST", "/api/people", { cookie, body: { name: "Sem número" } });
    const inv = await call("POST", "/api/people/" + added.body.person.id + "/invite", { cookie });
    expect(inv.status).toBe(400);
  });

  it("não se convida quem não é seu amigo", async () => {
    const owner = await ownerCookie();
    const hugo = await addAndJoin(owner, { name: "Hugo", phone: "81987650009" });
    const solo = await call("POST", "/api/people", { cookie: owner, body: { name: "Íris", phone: "85987650010" } });
    const res = await call("POST", "/api/people/" + solo.body.person.id + "/invite", { cookie: hugo.cookie });
    expect(res.status).toBe(404);
  });
});

describe("redefinição de senha", () => {
  it("quem adicionou a pessoa gera o link; a senha nova entra e as sessões antigas caem", async () => {
    const owner = await ownerCookie();
    const joana = await addAndJoin(owner, { name: "Joana", phone: "91987650011", password: "antiga12" });
    const inv = await call("POST", "/api/people/" + joana.id + "/recovery", { cookie: owner });
    expect(inv.status).toBe(200);
    expect(inv.body.kind).toBe("reset");
    const token = tokenOf(inv.body.url);
    const acc = await call("POST", "/api/invites/" + token + "/accept", { body: { password: "nova1234" } });
    expect(acc.status).toBe(200);
    expect((await call("GET", "/api/me", { cookie: joana.cookie })).status).toBe(401);
    expect((await call("POST", "/api/auth/login", { body: { phone: "91987650011", password: "antiga12" } })).status).toBe(401);
    expect((await call("POST", "/api/auth/login", { body: { phone: "91987650011", password: "nova1234" } })).status).toBe(200);
  });

  it("um amigo qualquer não pode gerar redefinição de outra pessoa", async () => {
    const owner = await ownerCookie();
    const kiko = await addAndJoin(owner, { name: "Kiko", phone: "11987650012" });
    const lia = await addAndJoin(owner, { name: "Lia", phone: "11987650013" });
    // Kiko adiciona Lia (que já tem conta) como amiga e tenta redefinir a senha dela
    const added = await call("POST", "/api/people", { cookie: kiko.cookie, body: { name: "Lia", phone: "11987650013" } });
    expect(added.body.person.id).toBe(lia.id);
    const res = await call("POST", "/api/people/" + lia.id + "/recovery", { cookie: kiko.cookie });
    expect(res.status).toBe(403);
  });

  it("ninguém redefine a senha do dono por link", async () => {
    const owner = await ownerCookie();
    const mel = await addAndJoin(owner, { name: "Mel", phone: "11987650014" });
    const me = await call("GET", "/api/me", { cookie: owner });
    const res = await call("POST", "/api/people/" + me.body.user.id + "/recovery", { cookie: mel.cookie });
    expect(res.status).toBe(403);
  });
});

describe("convite não pode ser gerado por quem só virou amigo", () => {
  it("outra pessoa adiciona o mesmo celular, vira amiga, mas não consegue criar a senha no lugar dela", async () => {
    const owner = await ownerCookie();
    const nina = await call("POST", "/api/people", { cookie: owner, body: { name: "Nina", phone: "11987650020" } });
    const oto = await addAndJoin(owner, { name: "Oto", phone: "11987650021" });

    const mesma = await call("POST", "/api/people", { cookie: oto.cookie, body: { name: "Nina", phone: "(11) 98765-0020" } });
    expect(mesma.body.person.id).toBe(nina.body.person.id);
    const tentativa = await call("POST", "/api/people/" + nina.body.person.id + "/invite", { cookie: oto.cookie });
    expect(tentativa.status).toBe(403);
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
    expect(ok.body.person).toMatchObject({ id: p.id, name: "Vó Nena", phone: "+5511987650031" });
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
    expect((await call("PATCH", "/api/people/" + b.id, { cookie: tom.cookie, body: { name: "Solange" } })).status).toBe(403);
    expect((await call("PATCH", "/api/people/" + tom.id, { cookie: owner, body: { name: "Tomás" } })).status).toBe(403);
  });
});

describe("entrar só pelo link, sem senha", () => {
  it("o link abre a conta; a senha é criada depois, sem pedir a atual", async () => {
    const owner = await ownerCookie();
    const added = await call("POST", "/api/people", { cookie: owner, body: { name: "Nina", phone: "51987650031" } });
    const inv = await call("POST", "/api/people/" + added.body.person.id + "/invite", { cookie: owner });

    const acc = await call("POST", "/api/invites/" + tokenOf(inv.body.url) + "/accept", { body: {} });
    expect(acc.status).toBe(200);
    expect(acc.body.user).toMatchObject({ name: "Nina", registrationStatus: "confirmed", hasPassword: false });
    expect((await call("GET", "/api/me", { cookie: acc.cookie })).body.user.hasPassword).toBe(false);

    // sem senha, não há como entrar pela tela de login
    expect((await call("POST", "/api/auth/login", { body: { phone: "51987650031", password: "qualquer1" } })).status).toBe(401);

    const criar = await call("POST", "/api/me/password", { cookie: acc.cookie, body: { next: "minhasenha" } });
    expect(criar.status).toBe(200);
    expect((await call("GET", "/api/me", { cookie: acc.cookie })).body.user.hasPassword).toBe(true);
    expect((await call("POST", "/api/auth/login", { body: { phone: "51987650031", password: "minhasenha" } })).status).toBe(200);

    // com senha criada, trocar volta a exigir a atual
    expect((await call("POST", "/api/me/password", { cookie: acc.cookie, body: { next: "outra1234" } })).status).toBe(403);
    expect((await call("POST", "/api/me/password", { cookie: acc.cookie, body: { current: "minhasenha", next: "outra1234" } })).status).toBe(200);
  });

  it("o link sem senha só vale uma vez", async () => {
    const owner = await ownerCookie();
    const added = await call("POST", "/api/people", { cookie: owner, body: { name: "Otto", phone: "51987650032" } });
    const inv = await call("POST", "/api/people/" + added.body.person.id + "/invite", { cookie: owner });
    const token = tokenOf(inv.body.url);
    // só abrir a página (como a prévia do WhatsApp faz) não gasta o convite
    expect((await call("GET", "/api/invites/" + token)).status).toBe(200);
    expect((await call("GET", "/api/invites/" + token)).status).toBe(200);
    expect((await call("POST", "/api/invites/" + token + "/accept", { body: {} })).status).toBe(200);
    expect((await call("POST", "/api/invites/" + token + "/accept", { body: {} })).status).toBe(410);
  });

  it("link de acesso para quem já tem senha entra sem apagar a senha nem derrubar as outras sessões", async () => {
    const owner = await ownerCookie();
    const paula = await addAndJoin(owner, { name: "Paula", phone: "51987650033", password: "antiga12" });
    const reset = await call("POST", "/api/people/" + paula.id + "/recovery", { cookie: owner });
    const acc = await call("POST", "/api/invites/" + tokenOf(reset.body.url) + "/accept", { body: {} });
    expect(acc.status).toBe(200);
    expect(acc.body.user.hasPassword).toBe(true);
    expect((await call("GET", "/api/me", { cookie: paula.cookie })).status).toBe(200);
    expect((await call("POST", "/api/auth/login", { body: { phone: "51987650033", password: "antiga12" } })).status).toBe(200);
  });
});
