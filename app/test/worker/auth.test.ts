import { describe, expect, it } from "vitest";
import { call, db, OWNER, ownerCookie, SETUP_TOKEN } from "./helpers";

describe("instalação", () => {
  it("começa pedindo instalação", async () => {
    const res = await call("GET", "/api/setup/status");
    expect(res.body).toEqual({ needsSetup: true });
  });

  it("recusa token errado", async () => {
    const res = await call("POST", "/api/setup", { body: { token: "errado", ...OWNER } });
    expect(res.status).toBe(403);
    expect((await call("GET", "/api/setup/status")).body.needsSetup).toBe(true);
  });

  it("recusa celular inválido e senha curta", async () => {
    const semFone = await call("POST", "/api/setup", { body: { token: SETUP_TOKEN, ...OWNER, phone: "123" } });
    expect(semFone.status).toBe(400);
    const curta = await call("POST", "/api/setup", { body: { token: SETUP_TOKEN, ...OWNER, password: "12345" } });
    expect(curta.status).toBe(400);
  });

  it("cria o dono e já devolve sessão", async () => {
    const res = await call("POST", "/api/setup", { body: { token: SETUP_TOKEN, ...OWNER } });
    expect(res.status).toBe(200);
    expect(res.cookie).toMatch(/^zerup_session=/);
    const me = await call("GET", "/api/me", { cookie: res.cookie });
    expect(me.body.user).toMatchObject({
      name: "Alê",
      phone: "+5511987650001",
      isOwner: true,
      defaultCurrency: "BRL",
    });
    expect(me.body.user.passwordHash).toBeUndefined();
  });

  it("não instala duas vezes", async () => {
    const res = await call("POST", "/api/setup", { body: { token: SETUP_TOKEN, ...OWNER, phone: "11987650099" } });
    expect(res.status).toBe(403);
    expect((await call("GET", "/api/setup/status")).body.needsSetup).toBe(false);
  });
});

describe("sessão", () => {
  it("sem cookie a API responde 401 em JSON, nunca HTML", async () => {
    const res = await call("GET", "/api/me");
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: "unauthorized" });
  });

  it("rota de API inexistente responde 404 em JSON", async () => {
    const res = await call("GET", "/api/nao-existe");
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: "not_found" });
  });

  it("entra com o celular digitado em outro formato", async () => {
    for (const phone of ["(11) 98765-0001", "+55 11 98765-0001", "011987650001", "1187650001"]) {
      const res = await call("POST", "/api/auth/login", { body: { phone, password: OWNER.password } });
      expect(res.status, phone).toBe(200);
      expect(res.cookie).toMatch(/^zerup_session=/);
    }
  });

  it("celular desconhecido e senha errada dão a mesma resposta", async () => {
    const a = await call("POST", "/api/auth/login", { body: { phone: "11999990000", password: "qualquer1" } });
    const b = await call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: "errada123" } });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error).toBe(b.body.error);
    await db().prepare("UPDATE users SET failed_logins = 0, locked_until = NULL").run();
  });

  it("sair invalida a sessão", async () => {
    const cookie = await ownerCookie();
    expect((await call("POST", "/api/auth/logout", { cookie })).status).toBe(200);
    expect((await call("GET", "/api/me", { cookie })).status).toBe(401);
  });

  it("sessão vencida não vale", async () => {
    const cookie = await ownerCookie();
    await db().prepare("UPDATE sessions SET expires_at = 1").run();
    expect((await call("GET", "/api/me", { cookie })).status).toBe(401);
  });

  it("escrita vinda de outra origem é recusada", async () => {
    const cookie = await ownerCookie();
    const res = await call("PATCH", "/api/me", {
      cookie,
      body: { name: "Invasor" },
      origin: "https://outro.exemplo",
    });
    expect(res.status).toBe(403);
  });
});

describe("bloqueio por tentativas", () => {
  it("cinco senhas erradas bloqueiam, e a certa também é recusada durante o bloqueio", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: "errada123" } });
      expect(res.status).toBe(401);
    }
    const locked = await call("POST", "/api/auth/login", {
      body: { phone: OWNER.phone, password: OWNER.password },
    });
    expect(locked.status).toBe(423);
    expect(locked.body.error).toBe("locked");
  });

  it("passado o bloqueio, a senha certa entra de novo", async () => {
    await db().prepare("UPDATE users SET locked_until = 1").run();
    const res = await call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: OWNER.password } });
    expect(res.status).toBe(200);
  });
});

describe("perfil", () => {
  it("altera nome e moeda padrão", async () => {
    const cookie = await ownerCookie();
    const res = await call("PATCH", "/api/me", { cookie, body: { name: "  Alexandre  ", defaultCurrency: "USD" } });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ name: "Alexandre", defaultCurrency: "USD" });
    await call("PATCH", "/api/me", { cookie, body: { name: "Alê", defaultCurrency: "BRL" } });
  });

  it("recusa nome vazio e moeda malformada", async () => {
    const cookie = await ownerCookie();
    expect((await call("PATCH", "/api/me", { cookie, body: { name: "   " } })).status).toBe(400);
    expect((await call("PATCH", "/api/me", { cookie, body: { defaultCurrency: "reais" } })).status).toBe(400);
  });

  it("trocar a senha exige a atual e derruba as outras sessões", async () => {
    const outra = await ownerCookie();
    const cookie = await ownerCookie();
    const errada = await call("POST", "/api/me/password", {
      cookie,
      body: { current: "naoehessa", next: "novasenha1" },
    });
    expect(errada.status).toBe(403);
    const ok = await call("POST", "/api/me/password", {
      cookie,
      body: { current: OWNER.password, next: "novasenha1" },
    });
    expect(ok.status).toBe(200);
    expect((await call("GET", "/api/me", { cookie })).status).toBe(200);
    expect((await call("GET", "/api/me", { cookie: outra })).status).toBe(401);
    const velha = await call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: OWNER.password } });
    expect(velha.status).toBe(401);
    // volta ao estado inicial para os demais testes do arquivo
    await call("POST", "/api/me/password", { cookie, body: { current: "novasenha1", next: OWNER.password } });
    await db().prepare("UPDATE users SET failed_logins = 0, locked_until = NULL").run();
  });
});

describe("bloqueio com tentativas em paralelo", () => {
  it("doze senhas erradas ao mesmo tempo não passam de cinco verificações", async () => {
    await db().prepare("UPDATE users SET failed_logins = 0, locked_until = NULL").run();
    const tentativas = await Promise.all(
      Array.from({ length: 12 }, (_, i) => call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: "errada" + i } })),
    );
    const verificadas = tentativas.filter((r) => r.status === 401).length;
    const barradas = tentativas.filter((r) => r.status === 423).length;
    expect(verificadas).toBeLessThanOrEqual(5);
    expect(verificadas + barradas).toBe(12);
    const certa = await call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: OWNER.password } });
    expect(certa.status).toBe(423);
    await db().prepare("UPDATE users SET failed_logins = 0, locked_until = NULL").run();
  });
});

describe("custo da senha muda sem ninguém perder o acesso", () => {
  it("senha gravada com outro número de iterações entra e é regravada com o atual", async () => {
    const { hashPassword } = await import("../../src/worker/auth/password");
    const antiga = await hashPassword(OWNER.password, 300);
    await db()
      .prepare("UPDATE users SET password_hash = ?, password_salt = ?, password_iters = ?, failed_logins = 0, locked_until = NULL WHERE is_owner = 1")
      .bind(antiga.hash, antiga.salt, antiga.iters)
      .run();

    const entra = await call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: OWNER.password } });
    expect(entra.status).toBe(200);
    const linha = await db().prepare("SELECT password_iters AS n, password_hash AS h FROM users WHERE is_owner = 1").first<{ n: number; h: string }>();
    expect(linha!.n).toBe(1000);
    expect(linha!.h).not.toBe(antiga.hash);

    const deNovo = await call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: OWNER.password } });
    expect(deNovo.status).toBe(200);
    const errada = await call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: "outra-senha" } });
    expect(errada.status).toBe(401);
    await db().prepare("UPDATE users SET failed_logins = 0, locked_until = NULL").run();
  });
});
