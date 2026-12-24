import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { activityNote } from "../../src/shared/activity-text";
import { allowedEndpoint, setPushTransport } from "../../src/worker/lib/push";
import { addAndJoin, call, db, ownerCookie, PASSWORD } from "./helpers";

let ale: { id: string; cookie: string };
let bia: { id: string; cookie: string; email: string };

type Envio = { url: string; init: RequestInit };
let envios: Envio[] = [];
let resposta = 201;

const b64url = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** Um "navegador" de mentira: gera as chaves que o aparelho geraria ao assinar. */
async function aparelho(endpoint: string) {
  const par = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const publica = new Uint8Array((await crypto.subtle.exportKey("raw", par.publicKey)) as ArrayBuffer);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { par, publica, auth, sub: { endpoint, keys: { p256dh: b64url(publica), auth: b64url(auth) } } };
}

const junta = (...partes: Uint8Array[]) => {
  const out = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) {
    out.set(p, i);
    i += p.length;
  }
  return out;
};
const txt = (s: string) => new TextEncoder().encode(s);

async function hkdf(salt: Uint8Array, ikm: Uint8Array | ArrayBuffer, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/** Decifra como o navegador decifraria (RFC 8291 e RFC 8188), sem usar a biblioteca do servidor. */
async function decifrar(d: Awaited<ReturnType<typeof aparelho>>, corpo: Uint8Array): Promise<string> {
  const salt = corpo.slice(0, 16);
  const idLen = corpo[20]!;
  const doServidor = corpo.slice(21, 21 + idLen);
  const cifrado = corpo.slice(21 + idLen);
  const chaveServidor = await crypto.subtle.importKey("raw", doServidor, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const segredo = await crypto.subtle.deriveBits({ name: "ECDH", public: chaveServidor } as never, d.par.privateKey, 256);
  const ikm = await hkdf(d.auth, segredo, junta(txt("WebPush: info\0"), d.publica, doServidor), 32);
  const cek = await hkdf(salt, ikm, txt("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, txt("Content-Encoding: nonce\0"), 12);
  const chave = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const claro = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, chave, cifrado));
  // o texto termina no delimitador 0x02; depois dele só há zeros de preenchimento
  return new TextDecoder().decode(claro.slice(0, claro.lastIndexOf(2)));
}

const despesa = (guid: string) => ({
  guid,
  description: "Pizza",
  costMinor: 6000,
  currencyCode: "BRL",
  date: "2026-11-30",
  paid: { [ale.id]: 6000 },
  split: { type: "equal", userIds: [ale.id, bia.id] },
});

const linhas = async () => (await db().prepare("select user_id, endpoint from push_subscriptions order by endpoint").all()).results;

beforeAll(async () => {
  const cookie = await ownerCookie();
  ale = { id: (await call("GET", "/api/me", { cookie })).body.user.id, cookie };
  bia = await addAndJoin(cookie, { name: "Bia Souza", phone: "21998760301" });
  setPushTransport(async (url, init) => {
    envios.push({ url, init });
    return new Response(null, { status: resposta });
  });
});

afterEach(async () => {
  envios = [];
  resposta = 201;
  await db().prepare("delete from push_subscriptions").run();
});

describe("endereço do serviço de push", () => {
  it("aceita só os serviços conhecidos, em https", () => {
    expect(allowedEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(allowedEndpoint("https://web.push.apple.com/QGx")).toBe(true);
    expect(allowedEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(allowedEndpoint("https://wns2-by3p.notify.windows.com/w/?token=x")).toBe(true);

    expect(allowedEndpoint("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(allowedEndpoint("https://fcm.googleapis.com.evil.example/x")).toBe(false);
    expect(allowedEndpoint("https://xpush.apple.com/x")).toBe(false);
    expect(allowedEndpoint("https://push.apple.com.evil.example/x")).toBe(false);
    expect(allowedEndpoint("https://user:pw@fcm.googleapis.com/x")).toBe(false);
    expect(allowedEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(allowedEndpoint("https://127.0.0.1/x")).toBe(false);
    expect(allowedEndpoint("nada")).toBe(false);
  });
});

describe("ligar e desligar", () => {
  it("a chave pública só sai para quem está logado", async () => {
    expect((await call("GET", "/api/push/key")).status).toBe(401);
    const res = await call("GET", "/api/push/key", { cookie: ale.cookie });
    expect(res.status).toBe(200);
    expect(res.body.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
  });

  it("recusa endereço desconhecido e chaves malformadas", async () => {
    const d = await aparelho("https://fcm.googleapis.com/fcm/send/ruim");
    const fora = await call("POST", "/api/push/subscribe", { cookie: ale.cookie, body: { ...d.sub, endpoint: "https://exemplo.com/push" } });
    expect(fora.status).toBe(400);
    const chave = await call("POST", "/api/push/subscribe", { cookie: ale.cookie, body: { endpoint: d.sub.endpoint, keys: { p256dh: "curta", auth: d.sub.keys.auth } } });
    expect(chave.status).toBe(400);
    expect(await linhas()).toHaveLength(0);
  });

  it("repetir não duplica, e o mesmo aparelho com outra pessoa passa a ser dela", async () => {
    const d = await aparelho("https://fcm.googleapis.com/fcm/send/compartilhado");
    expect((await call("POST", "/api/push/subscribe", { cookie: ale.cookie, body: d.sub })).status).toBe(200);
    expect((await call("POST", "/api/push/subscribe", { cookie: ale.cookie, body: d.sub })).status).toBe(200);
    expect(await linhas()).toEqual([{ user_id: ale.id, endpoint: d.sub.endpoint }]);

    expect((await call("POST", "/api/push/subscribe", { cookie: bia.cookie, body: d.sub })).status).toBe(200);
    expect(await linhas()).toEqual([{ user_id: bia.id, endpoint: d.sub.endpoint }]);

    // quem não é mais dono não consegue desligar a assinatura alheia
    await call("POST", "/api/push/unsubscribe", { cookie: ale.cookie, body: { endpoint: d.sub.endpoint } });
    expect(await linhas()).toHaveLength(1);
    await call("POST", "/api/push/unsubscribe", { cookie: bia.cookie, body: { endpoint: d.sub.endpoint } });
    expect(await linhas()).toHaveLength(0);
  });

  it("guarda no máximo dez aparelhos por pessoa", async () => {
    for (let i = 0; i < 12; i++) {
      const d = await aparelho(`https://fcm.googleapis.com/fcm/send/muitos-${String(i).padStart(2, "0")}`);
      await call("POST", "/api/push/subscribe", { cookie: ale.cookie, body: d.sub });
    }
    expect(await linhas()).toHaveLength(10);
  });
});

describe("envio", () => {
  it("avisa quem participa da despesa, menos quem lançou, com o conteúdo cifrado para o aparelho", async () => {
    const daBia = await aparelho("https://fcm.googleapis.com/fcm/send/bia");
    const doAle = await aparelho("https://web.push.apple.com/ale");
    await call("POST", "/api/push/subscribe", { cookie: bia.cookie, body: daBia.sub });
    await call("POST", "/api/push/subscribe", { cookie: ale.cookie, body: doAle.sub });

    const res = await call("POST", "/api/expenses", { cookie: ale.cookie, body: despesa("guid-push-1") });
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(envios.length).toBeGreaterThan(0));
    // dá tempo de um envio indevido ao próprio autor aparecer
    await new Promise((r) => setTimeout(r, 50));

    expect(envios.map((e) => e.url)).toEqual([daBia.sub.endpoint]);
    const { init } = envios[0]!;
    const headers = init.headers as Record<string, string>;
    expect(init.method).toBe("POST");
    expect(headers["content-encoding"]).toBe("aes128gcm");
    expect(headers.ttl).toBe("86400");
    expect(headers.urgency).toBe("high");
    expect(headers.authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{87}$/);

    // o token diz a quem se destina e quem envia
    const claims = JSON.parse(atob(headers.authorization!.split("t=")[1]!.split(",")[0]!.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")));
    expect(claims.aud).toBe("https://fcm.googleapis.com");
    expect(claims.sub).toBe("https://zerup.test");
    expect(claims.exp).toBeGreaterThan(Date.now() / 1000);

    // a assinatura confere com a chave pública anunciada em `k=`, que é a mesma que o app entrega ao navegador
    const de64 = (v: string) => Uint8Array.from(atob(v.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));
    const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(headers.authorization!)!;
    const [cabecalho, corpoJwt, assinatura] = token!.split(".");
    const chavePublica = await crypto.subtle.importKey("raw", de64(k!), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(
      await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, chavePublica, de64(assinatura!), new TextEncoder().encode(`${cabecalho}.${corpoJwt}`)),
    ).toBe(true);
    expect(k).toBe((await call("GET", "/api/push/key", { cookie: ale.cookie })).body.publicKey);

    const nota = JSON.parse(await decifrar(daBia, init.body as Uint8Array));
    expect(nota).toEqual({
      title: "Alê lançou “Pizza”",
      body: "R$ 60,00",
      url: "/despesas/" + res.body.expense.id,
      tag: res.body.expense.id,
    });
  });

  it("apaga a assinatura que o serviço diz que não existe mais", async () => {
    const d = await aparelho("https://fcm.googleapis.com/fcm/send/morta");
    await call("POST", "/api/push/subscribe", { cookie: bia.cookie, body: d.sub });
    resposta = 410;
    await call("POST", "/api/expenses", { cookie: ale.cookie, body: despesa("guid-push-2") });
    await vi.waitFor(async () => expect(await linhas()).toHaveLength(0));
    expect(envios).toHaveLength(1);
  });

  it("falha do serviço não derruba a despesa nem apaga a assinatura", async () => {
    const d = await aparelho("https://fcm.googleapis.com/fcm/send/instavel");
    await call("POST", "/api/push/subscribe", { cookie: bia.cookie, body: d.sub });
    resposta = 500;
    const res = await call("POST", "/api/expenses", { cookie: ale.cookie, body: despesa("guid-push-3") });
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(envios).toHaveLength(1));
    expect(await linhas()).toHaveLength(1);
  });

  it("quem saiu da conta para de receber", async () => {
    const login = await call("POST", "/api/auth/login", { body: { phone: bia.email, password: PASSWORD } });
    const d = await aparelho("https://fcm.googleapis.com/fcm/send/saiu");
    await call("POST", "/api/push/subscribe", { cookie: login.cookie, body: d.sub });
    expect(await linhas()).toHaveLength(1);
    await call("POST", "/api/auth/logout", { cookie: login.cookie });
    expect(await linhas()).toHaveLength(0);
  });

  it("sessão derrubada por fora também corta o envio", async () => {
    const login = await call("POST", "/api/auth/login", { body: { phone: bia.email, password: PASSWORD } });
    const d = await aparelho("https://fcm.googleapis.com/fcm/send/expirada");
    await call("POST", "/api/push/subscribe", { cookie: login.cookie, body: d.sub });
    await db().prepare("update sessions set expires_at = 1 where id = (select session_id from push_subscriptions)").run();
    await call("POST", "/api/expenses", { cookie: ale.cookie, body: despesa("guid-push-4") });
    await new Promise((r) => setTimeout(r, 80));
    expect(envios).toHaveLength(0);
  });

  it("o teste vai só para o aparelho que pediu", async () => {
    const semNada = await call("POST", "/api/push/test", { cookie: ale.cookie });
    expect(semNada.status).toBe(404);

    const meu = await aparelho("https://fcm.googleapis.com/fcm/send/meu");
    await call("POST", "/api/push/subscribe", { cookie: ale.cookie, body: meu.sub });
    const outroLogin = await call("POST", "/api/auth/login", { body: { phone: "11987650001", password: "segredo1" } });
    const outro = await aparelho("https://fcm.googleapis.com/fcm/send/outro-aparelho");
    await call("POST", "/api/push/subscribe", { cookie: outroLogin.cookie, body: outro.sub });

    const res = await call("POST", "/api/push/test", { cookie: ale.cookie });
    expect(res.status).toBe(200);
    expect(res.body.sent).toBe(1);
    expect(envios.map((e) => e.url)).toEqual([meu.sub.endpoint]);
    expect(JSON.parse(await decifrar(meu, envios[0]!.init.body as Uint8Array)).tag).toBe("teste");
  });

  it("notifica comentário, criação e fechamento de grupo para todos os envolvidos", async () => {
    const doAle = await aparelho("https://fcm.googleapis.com/fcm/send/grupo-ale");
    const daBia = await aparelho("https://fcm.googleapis.com/fcm/send/grupo-bia");
    await call("POST", "/api/push/subscribe", { cookie: ale.cookie, body: doAle.sub });
    await call("POST", "/api/push/subscribe", { cookie: bia.cookie, body: daBia.sub });

    const g = await call("POST", "/api/groups", { cookie: ale.cookie, body: { name: "Praia", groupType: "trip", memberIds: [bia.id] } });
    expect(g.status).toBe(200);
    await vi.waitFor(() => expect(envios).toHaveLength(1));
    expect(envios[0]!.url).toBe(daBia.sub.endpoint);

    envios = [];
    const exp = await call("POST", "/api/expenses", {
      cookie: ale.cookie,
      body: { ...despesa("guid-push-grupo"), groupId: g.body.group.id },
    });
    await vi.waitFor(() => expect(envios).toHaveLength(1));

    envios = [];
    await call("POST", `/api/expenses/${exp.body.expense.id}/comments`, { cookie: bia.cookie, body: { body: "Boa!" } });
    await vi.waitFor(() => expect(envios).toHaveLength(1));
    expect(envios[0]!.url).toBe(doAle.sub.endpoint);

    envios = [];
    const detail = (await call("GET", `/api/groups/${g.body.group.id}`, { cookie: ale.cookie })).body.group;
    await call("POST", `/api/groups/${g.body.group.id}/closing`, {
      cookie: ale.cookie,
      body: { close: true, version: detail.version, debts: detail.debts },
    });
    await vi.waitFor(() => expect(envios).toHaveLength(2));
    expect(envios.map((e) => e.url).sort()).toEqual([daBia.sub.endpoint, doAle.sub.endpoint].sort());
  });
});

describe("texto da notificação", () => {
  const base = { actorId: "u1", actorName: "Carlos Eduardo Lima" };

  it("usa o primeiro nome e junta valor e grupo", () => {
    expect(
      activityNote({ ...base, kind: "expense_updated", expenseId: "e1", groupId: "g1", data: { description: "Mercado", costMinor: 12345, currency: "BRL", groupName: "Casa" } }),
    ).toEqual({ title: "Carlos editou “Mercado”", body: "R$ 123,45, Casa", url: "/despesas/e1", tag: "e1" });
  });

  it("comentário mostra o texto; lembrete leva à pessoa; grupo leva ao grupo", () => {
    expect(activityNote({ ...base, kind: "comment_added", expenseId: "e1", data: { description: "Mercado", text: "paguei no pix" } }).body).toBe("“paguei no pix”");
    expect(activityNote({ ...base, kind: "reminder" })).toMatchObject({ title: "Carlos mandou um lembrete", url: "/amigos/u1" });
    expect(activityNote({ ...base, kind: "group_joined", groupId: "g1", data: { groupName: "Viagem", personName: "Duda Reis" } })).toMatchObject({
      title: "Duda entrou no grupo “Viagem”",
      body: "",
      url: "/grupos/g1",
    });
  });

  it("corta descrição longa para caber na notificação", () => {
    const nota = activityNote({ ...base, kind: "expense_created", expenseId: "e1", data: { description: "x".repeat(300) } });
    expect(nota.title.length).toBeLessThanOrEqual(110);
    expect(nota.title.endsWith("…")).toBe(true);
  });
});
