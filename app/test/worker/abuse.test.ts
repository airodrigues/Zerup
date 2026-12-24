import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { call, clearAttempts, db, ORIGIN, PASSWORD, register } from "./helpers";
import { networkOf } from "../../src/worker/lib/usage";

const login = (phone: string, password: string, ip: string) =>
  call("POST", "/api/auth/login", { body: { phone, password }, ip });
const wrong = async (phone: string, ip: string, times: number) => {
  const out: number[] = [];
  for (let i = 0; i < times; i++) out.push((await login(phone, "errada-" + i, ip)).status);
  return out;
};
const month = new Date().toISOString().slice(0, 7);
const setCount = (key: string, count: number) =>
  db()
    .prepare("INSERT INTO usage_counts (key,count,expires_at) VALUES (?1,?2,?3) ON CONFLICT(key) DO UPDATE SET count=?2")
    .bind(month + ":" + key, count, Date.now() + 86400000)
    .run();

afterEach(clearAttempts);

describe("tentativas de senha", () => {
  it("quem erra de outra rede não tranca a conta do dono", async () => {
    const { email } = await register("Alvo");
    expect((await wrong(email, "203.0.113.9", 6)).at(-1)).toBe(423);
    expect((await login(email, PASSWORD, "198.51.100.7")).status).toBe(200);
  });

  it("uma rede não testa contas sem limite", async () => {
    const seen: number[] = [];
    for (let i = 0; i < 61; i++) seen.push((await login("pessoa" + i + "@zerup.test", "123456", "203.0.113.20")).status);
    expect(seen.slice(0, 60).every((s) => s === 401)).toBe(true);
    expect(seen[60]).toBe(423);
    expect((await login("pessoa@zerup.test", "123456", "203.0.113.21")).status).toBe(401);
  });

  it("entradas corretas não gastam o limite da rede", async () => {
    const { email } = await register("Família");
    for (let i = 0; i < 65; i++) expect((await login(email, PASSWORD, "203.0.113.30")).status).toBe(200);
  });

  it("muitas redes juntas não testam uma conta sem limite", async () => {
    const { email } = await register("Distribuído");
    for (let i = 0; i < 30; i++) expect(await wrong(email, "203.0.113." + (100 + i), 1)).toEqual([401]);
    expect(await wrong(email, "203.0.113.200", 1)).toEqual([423]);
  });

  it("o bloqueio não revela se a conta existe", async () => {
    const { email } = await register("Existe");
    expect(await wrong(email, "203.0.113.40", 6)).toEqual(await wrong("ninguem@zerup.test", "203.0.113.41", 6));
  });

  it("recuperar a senha por e-mail libera a entrada", async () => {
    const { email } = await register("Recupera");
    await wrong(email, "203.0.113.50", 6);
    const t = (await call("POST", "/api/access/code", { body: { email, purpose: "reset" } })).body;
    await call("POST", "/api/access/confirm", { body: { id: t.id, code: t.demoCode, password: "senha-nova-123" }, ip: "203.0.113.50" });
    expect((await login(email, "senha-nova-123", "203.0.113.50")).status).toBe(200);
  });
});

describe("rede de origem", () => {
  it("trata um bloco residencial IPv6 como uma só rede", () => {
    expect(networkOf("2001:db8:1:2::1")).toBe(networkOf("2001:db8:1:2:aaaa:bbbb:cccc:dddd"));
    expect(networkOf("2001:db8:1:2::1")).not.toBe(networkOf("2001:db8:1:3::1"));
    expect(networkOf("2001:db8::1")).toBe(networkOf("2001:db8:0:0:5::1"));
    expect(networkOf("203.0.113.9")).toBe("203.0.113.9");
  });
});

describe("cotas do serviço", () => {
  const code = (email: string, purpose: string, ip: string) =>
    call("POST", "/api/access/code", { body: { email, purpose }, ip });

  it("cadastros não consomem a reserva de recuperação de senha", async () => {
    const { email } = await register("Reserva");
    await setCount("mail", 800);
    expect((await code("novo@zerup.test", "register", "203.0.113.60")).status).toBe(423);
    expect((await code(email, "reset", "203.0.113.60")).status).toBe(200);
    await setCount("mail", 0);
  });

  it("uma rede não pede códigos sem limite", async () => {
    const seen: number[] = [];
    for (let i = 0; i < 21; i++) seen.push((await code("c" + i + "@zerup.test", "register", "203.0.113.70")).status);
    expect(seen.filter((s) => s === 200)).toHaveLength(20);
    expect(seen[20]).toBe(423);
    expect((await code("outra@zerup.test", "register", "203.0.113.71")).status).toBe(200);
  });

  it("uma conta não esgota a leitura de recibos das demais", async () => {
    const a = await register("Muitas fotos");
    const b = await register("Primeira foto");
    const scan = async (cookie: string) =>
      (
        await exports.default.fetch(
          new Request(ORIGIN + "/api/receipts/scan", {
            method: "POST",
            headers: { cookie, origin: ORIGIN, "content-type": "image/jpeg" },
            body: new Uint8Array([1, 2, 3]),
          }),
        )
      ).status;
    for (let i = 0; i < 30; i++) expect(await scan(a.cookie)).toBe(200);
    expect(await scan(a.cookie)).toBe(423);
    expect(await scan(b.cookie)).toBe(200);
    // o painel continua mostrando o total do serviço, sem identificar contas
    const { usage } = (await call("GET", "/api/ops")).body;
    expect(usage.scan).toBe(31);
    expect(Object.keys(usage).every((k) => ["mail", "scan", "live"].includes(k))).toBe(true);
  });
});
