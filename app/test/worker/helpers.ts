import { env, exports } from "cloudflare:workers";

export const ORIGIN = "https://zerup.test";
export const SETUP_TOKEN = "test-setup-token";

export type Reply<T = any> = { status: number; body: T; cookie: string | null };

/** Chama a API em processo. `cookie` é o valor devolvido por um login anterior. */
export async function call<T = any>(
  method: string,
  path: string,
  opts: { account?:string; ip?: string; body?: unknown; cookie?: string | null; origin?: string | null } = {},
): Promise<Reply<T>> {
  const headers = new Headers();
  if (opts.body !== undefined) headers.set("content-type", "application/json");
  if (opts.account) headers.set("X-Zerup-Account",opts.account);
  if (opts.cookie) headers.set("cookie", opts.cookie);
  if (opts.ip) headers.set("cf-connecting-ip", opts.ip);
  const origin = opts.origin === undefined ? ORIGIN : opts.origin;
  if (origin && method !== "GET") headers.set("origin", origin);
  const res = await exports.default.fetch(
    new Request(ORIGIN + path, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
  );
  const text = await res.text();
  let body: any = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* corpo sem JSON */
  }
  // Ao entrar por biometria, a resposta limpa o cookie do desafio e cria o da sessão.
  const cookies = res.headers.getSetCookie();
  const setCookie = cookies.find((value) => value.startsWith("zerup_session=")) ?? cookies[0];
  const cookie = setCookie ? setCookie.split(";")[0]! : null;
  return { status: res.status, body, cookie };
}

/** Senha das contas criadas por e-mail nos testes. */
export const PASSWORD = "4071";

export const OWNER = { name: "Alê", phone: "11987650001", password: "7391" };

/** Cria o dono (se ainda não existir) e devolve o cookie de sessão dele. */
export async function ownerCookie(): Promise<string> {
  const status = await call("GET", "/api/setup/status");
  if (status.body.needsSetup) {
    const res = await call("POST", "/api/setup", { body: { token: SETUP_TOKEN, ...OWNER } });
    if (res.status !== 200) throw new Error("setup falhou: " + res.status + " " + JSON.stringify(res.body));
    return res.cookie!;
  }
  const res = await call("POST", "/api/auth/login", { body: { phone: OWNER.phone, password: OWNER.password } });
  if (res.status !== 200) throw new Error("login do dono falhou: " + res.status + " " + JSON.stringify(res.body));
  return res.cookie!;
}

/** Vincula um e-mail fictício e um PIN a quem entrou só pelo link. Devolve o e-mail. */
export async function saveAccess(cookie: string, password = PASSWORD) {
  const { email, ...ticket } = await emailTicket(undefined, "link", cookie);
  const res = await call("POST", "/api/access/confirm", { cookie, body: { ...ticket, password } });
  if (res.status !== 200) throw new Error("vínculo falhou: " + res.status + " " + JSON.stringify(res.body));
  return email;
}

/** Confirma um e-mail fictício e devolve o que as telas de cadastro e de vínculo enviam. */
export async function emailTicket(email = crypto.randomUUID() + "@zerup.test", purpose = "register", cookie?: string) {
  // Cada pessoa cadastra do seu aparelho: o limite por IP não pode misturar o elenco do teste.
  const ip = "2001:db8:" + crypto.randomUUID().slice(0, 4) + ":" + crypto.randomUUID().slice(0, 4) + "::1";
  const res = await call("POST", "/api/access/code", { cookie, body: { email, purpose }, ip });
  if (res.status !== 200) throw new Error("código falhou: " + res.status + " " + JSON.stringify(res.body));
  return { email, id: res.body.id as string, code: res.body.demoCode as string };
}

export async function register(name: string, email?: string) {
  const { email: address, ...ticket } = await emailTicket(email);
  const res = await call("POST", "/api/access/confirm", { body: { ...ticket, name, password: PASSWORD } });
  if (res.status !== 200) throw new Error("cadastro falhou: " + res.status + " " + JSON.stringify(res.body));
  return { id: res.body.user.id as string, cookie: res.cookie!, email: address };
}

/** Esquece as tentativas de senha registradas, como se o prazo do bloqueio tivesse passado. */
export const clearAttempts = () => db().prepare("DELETE FROM usage_counts WHERE key LIKE 'login%'").run();

/** Adiciona uma pessoa como amiga de quem está logado, convida e aceita; devolve o cookie dela. */
export async function addAndJoin(
  inviterCookie: string,
  person: { name: string; phone: string; password?: string },
): Promise<{ id: string; cookie: string; email: string }> {
  const added = await call("POST", "/api/people", {
    cookie: inviterCookie,
    body: { name: person.name, phone: person.phone },
  });
  const id = added.body.person.id as string;
  const inv = await call("POST", "/api/people/" + id + "/invite", { cookie: inviterCookie });
  const token = (inv.body.url as string).split("/").pop()!;
  const acc = await call("POST", "/api/invites/" + token + "/accept", { body: {} });
  if (acc.status !== 200) throw new Error("aceite falhou: " + acc.status + " " + JSON.stringify(acc.body));
  return { id, cookie: acc.cookie!, email: await saveAccess(acc.cookie!, person.password ?? PASSWORD) };
}

export const db = () => env.DB;
