import { env, exports } from "cloudflare:workers";

export const ORIGIN = "https://zerup.test";
export const SETUP_TOKEN = "test-setup-token";

export type Reply<T = any> = { status: number; body: T; cookie: string | null };

/** Chama a API em processo. `cookie` é o valor devolvido por um login anterior. */
export async function call<T = any>(
  method: string,
  path: string,
  opts: { account?:string; body?: unknown; cookie?: string | null; origin?: string | null } = {},
): Promise<Reply<T>> {
  const headers = new Headers();
  if (opts.body !== undefined) headers.set("content-type", "application/json");
  if (opts.account) headers.set("X-Zerup-Account",opts.account);
  if (opts.cookie) headers.set("cookie", opts.cookie);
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

export const OWNER = { name: "Alê", phone: "11987650001", password: "segredo1" };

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

/** Adiciona uma pessoa como amiga de quem está logado, convida e aceita; devolve o cookie dela. */
export async function addAndJoin(
  inviterCookie: string,
  person: { name: string; phone: string; password?: string },
): Promise<{ id: string; cookie: string }> {
  const added = await call("POST", "/api/people", {
    cookie: inviterCookie,
    body: { name: person.name, phone: person.phone },
  });
  const id = added.body.person.id as string;
  const inv = await call("POST", "/api/people/" + id + "/invite", { cookie: inviterCookie });
  const token = (inv.body.url as string).split("/").pop()!;
  const acc = await call("POST", "/api/invites/" + token + "/accept", {
    body: { password: person.password ?? "segredo2" },
  });
  if (acc.status !== 200) throw new Error("aceite falhou: " + acc.status + " " + JSON.stringify(acc.body));
  return { id, cookie: acc.cookie! };
}

export const db = () => env.DB;
