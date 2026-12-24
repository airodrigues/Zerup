import { isoBase64URL as b64, isoCBOR, isoUint8Array } from "@simplewebauthn/server/helpers";
import { expect, it } from "vitest";
import { addAndJoin, call, db, emailTicket, ORIGIN, ownerCookie } from "./helpers";

const route = "/api/passkeys";
const join = (...chunks: Uint8Array<ArrayBuffer>[]) => isoUint8Array.concat(chunks);
const bytes = (...values: number[]) => new Uint8Array(values);
const digest = async (data: Uint8Array<ArrayBuffer>) => new Uint8Array(await crypto.subtle.digest("SHA-256", data));
const clientData = (type: string, challenge: string, origin = ORIGIN) =>
  b64.fromUTF8String(JSON.stringify({ type, origin, challenge, crossOrigin: false }));

// Autenticador de teste com uma chave ES256 efêmera. O Worker faz a verificação real do WebAuthn.
async function device() {
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const pub = await crypto.subtle.exportKey("jwk", keys.publicKey) as JsonWebKey;
  const cose = isoCBOR.encode(new Map<number, number | Uint8Array<ArrayBuffer>>([
    [1, 2], [3, -7], [-1, 1], [-2, b64.toBuffer(pub.x!)], [-3, b64.toBuffer(pub.y!)],
  ]));
  const rp = await digest(b64.toBuffer(b64.fromUTF8String(new URL(ORIGIN).hostname)));
  const key = crypto.getRandomValues(new Uint8Array(32));
  const id = b64.fromBuffer(key);
  const base = { id, rawId: id, type: "public-key", clientExtensionResults: {} };
  const integer = (n: Uint8Array<ArrayBuffer>) => {
    while (n[0] === 0 && n.length > 1) n = n.slice(1);
    if (n[0]! >= 128) n = join(bytes(0), n);
    return join(bytes(2, n.length), n);
  };
  return {
    id,
    register(challenge: string, flags = 0x45) {
      const authData = join(rp, bytes(flags, 0, 0, 0, 0), new Uint8Array(16), bytes(0, key.length), key, cose);
      const attestation = isoCBOR.encode(new Map<string, string | Uint8Array<ArrayBuffer> | Map<string, string>>([
        ["fmt", "none"], ["attStmt", new Map<string, string>()], ["authData", authData],
      ]));
      return { ...base, response: {
        clientDataJSON: clientData("webauthn.create", challenge), attestationObject: b64.fromBuffer(attestation),
      } };
    },
    async sign(challenge: string, userHandle: string, count = 1, flags = 5, origin = ORIGIN) {
      const authData = join(rp, bytes(flags, 0, 0, 0, count));
      const json = clientData("webauthn.get", challenge, origin);
      const payload = join(authData, await digest(b64.toBuffer(json)));
      const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, payload));
      const der = join(integer(raw.slice(0, 32)), integer(raw.slice(32)));
      return { ...base, response: {
        userHandle, clientDataJSON: json, authenticatorData: b64.fromBuffer(authData),
        signature: b64.fromBuffer(join(bytes(48, der.length), der)),
      } };
    },
  };
}

const begin = (cookie?: string, current?: string) => call("POST", route + "/register/options", { cookie, body: { current } });
const login = () => call("POST", route + "/login/options");
const loginVerify = (cookie: string | null, body: unknown) => call("POST", route + "/login/verify", { cookie, body });
const register = (cookie: string, body: unknown) => call("POST", route + "/register/verify", { cookie, body });

it("cadastra por sessão, autentica sem telefone, rejeita reutilização e respeita a remoção", async () => {
  const owner = await ownerCookie();
  const other = await addAndJoin(owner, { name: "Bia", phone: "11985430065" });
  const key = await device();
  expect((await begin()).status).toBe(401);
  const start = await begin(owner);
  expect(start.status).toBe(200);
  expect(start.body.authenticatorSelection).toMatchObject({ residentKey: "required", userVerification: "required" });
  const handle = start.body.user.id;
  const response = key.register(start.body.challenge);
  expect((await register(other.cookie + "; " + start.cookie, response)).status).toBe(410);
  const cookie = owner + "; " + start.cookie;
  expect((await register(cookie, response)).status).toBe(200);
  expect((await register(cookie, response)).status).toBe(410);
  expect((await begin(owner)).body.excludeCredentials[0].id).toBe(key.id);
  const list = await call("GET", route, { cookie: owner });
  expect(list.body.keys[0]).toMatchObject({ id: key.id, lastUsedAt: null });
  expect(list.body.keys[0]).not.toHaveProperty("publicKey");
  expect((await call("GET", route, { cookie: other.cookie })).body.keys).toEqual([]);
  expect((await call("DELETE", route + "/" + key.id, { cookie: other.cookie })).status).toBe(404);
  for (const [user, flags, origin] of [[handle, 1, ORIGIN], [handle, 5, "https://outro.test"], [b64.fromUTF8String(other.id), 5, ORIGIN]] as const) {
    const attempt = await login();
    const signed = await key.sign(attempt.body.challenge, user, 1, flags, origin);
    expect((await loginVerify(attempt.cookie, signed)).status).toBe(401);
  }
  const attempt = await login();
  expect(attempt.body.userVerification).toBe("required");
  const signed = await key.sign(attempt.body.challenge, handle);
  expect((await loginVerify(null, signed)).status).toBe(410);
  const second = await login();
  expect((await loginVerify(second.cookie, signed)).status).toBe(401);
  const forged = await login();
  const otherKey = await device();
  const wrongSignature = await otherKey.sign(forged.body.challenge, handle);
  expect((await loginVerify(forged.cookie, { ...wrongSignature, id: key.id, rawId: key.id })).status).toBe(401);
  const result = await loginVerify(attempt.cookie, signed);
  expect(result.status).toBe(200);
  expect(result.body.user.isOwner).toBeUndefined();
  expect((await call("GET", "/api/me", { cookie: result.cookie })).body.user.id).toBe(result.body.user.id);
  expect((await loginVerify(attempt.cookie, signed)).status).toBe(410);
  const repeated = await login();
  expect((await loginVerify(repeated.cookie, await key.sign(repeated.body.challenge, handle))).status).toBe(401);
  expect((await call("DELETE", route + "/" + key.id, { cookie: owner })).status).toBe(200);
  const revoked = await login();
  expect((await loginVerify(revoked.cookie, await key.sign(revoked.body.challenge, handle, 2))).status).toBe(401);
});

it("protege o cadastro e aceita convidados que entraram sem senha", async () => {
  const owner = await ownerCookie();
  const person = await call("POST", "/api/people", {cookie:owner,body:{name:"Ana",phone:"11985430067"}});
  const invite = await call("POST", "/api/people/"+person.body.person.id+"/invite", {cookie:owner});
  const guest = await call("POST", "/api/invites/" + invite.body.url.split("/").pop() + "/accept", { body: { ...await emailTicket(), name: "Ana", password: "segredo-longo-1" } });
  // Conta criada pelo Google não tem senha.
  await db().prepare("UPDATE users SET password_hash = NULL WHERE id = ?").bind(guest.body.user.id).run();
  expect((await call("GET", "/api/me", { cookie: guest.cookie })).body.user.hasPassword).toBe(false);
  const key = await device();
  const invalid = await begin(guest.cookie!);
  expect((await register(guest.cookie + "; " + invalid.cookie, key.register(invalid.body.challenge, 0x41))).status).toBe(400);
  const start = await begin(guest.cookie!);
  expect((await register(guest.cookie + "; " + start.cookie, key.register(start.body.challenge))).status).toBe(200);
  const attempt = await login();
  const signed = await key.sign(attempt.body.challenge, start.body.user.id, 0);
  const result = await loginVerify(attempt.cookie, signed);
  expect(result.body.user).toMatchObject({ id: guest.body.user.id });
  const expired = await login();
  await db().prepare("UPDATE passkey_challenges SET expires_at=0").run();
  expect((await loginVerify(expired.cookie, await key.sign(expired.body.challenge, start.body.user.id, 0))).status).toBe(410);
  await db().prepare("UPDATE sessions SET created_at = 0").run();
  expect((await begin(owner)).status).toBe(403);
  expect((await begin(owner, "segredo1")).status).toBe(200);
  expect((await begin(guest.cookie!)).status).toBe(200);
  const reset = await call("POST", "/api/people/" + guest.body.user.id + "/recovery", { cookie: owner });
  expect(reset.status).toBe(404);
  expect((await call("GET", route, { cookie: guest.cookie })).body.keys).toHaveLength(1);
});
