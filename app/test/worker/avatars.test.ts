import { env, exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { addAndJoin, call, ORIGIN, ownerCookie } from "./helpers";
import { cartoons, drawingKey, MAX_PHOTO_BYTES } from "../../src/shared/avatars";

const url = "/api/avatars";
const set = (cookie: string, key: string | null) => call("PUT", url, { cookie, body: { key } });
const get = async (cookie: string) => (await call("GET", url, { cookie })).body;
const upload = (cookie: string, body: BodyInit) => exports.default.fetch(new Request(ORIGIN + url, {
  method: "PUT", headers: { cookie, origin: ORIGIN, "content-type": "image/jpeg" }, body,
}));

it("permite escolher e retirar desenhos somente da própria conta", async () => {
  const owner = await ownerCookie();
  const bia = await addAndJoin(owner, { name: "Bia", phone: "11987643001" });
  const clara = await addAndJoin(owner, { name: "Clara", phone: "11987643002" });
  expect((await call("GET", url)).status).toBe(401);
  expect((await call("PUT", url, { cookie: owner, body: { key: drawingKey(0), userId: bia.id } })).status).toBe(400);
  expect((await set(bia.cookie, drawingKey(cartoons.length))).status).toBe(400);
  expect((await set(bia.cookie, "foto-outra")).status).toBe(400);
  expect((await set(bia.cookie, drawingKey(11))).status).toBe(200);
  expect((await get(bia.cookie))[bia.id]).toBe(drawingKey(11));
  expect((await get(owner))[bia.id]).toBe(drawingKey(11));
  expect((await set(bia.cookie, "turma2-0")).status).toBe(200);
  expect((await get(owner))[bia.id]).toBe("turma2-0");
  for (let i = 0; i < 6; i++) {
    const key = `futebol1-${i}`;
    expect((await set(bia.cookie, key)).status).toBe(200);
    expect((await get(owner))[bia.id]).toBe(key);
  }
  expect((await set(bia.cookie, "futebol1-6")).status).toBe(400);
  expect((await set(bia.cookie, "turma9-0")).status).toBe(400);
  expect((await set(bia.cookie, drawingKey(11))).status).toBe(200);
  expect((await get(clara.cookie))[bia.id]).toBeUndefined();
  await call("POST", "/api/groups", { cookie: owner, body: { name: "Férias", groupType: "trip", memberIds: [bia.id, clara.id] } });
  expect((await get(clara.cookie))[bia.id]).toBe(drawingKey(11));
  expect((await set(bia.cookie, null)).status).toBe(200);
  expect((await get(owner))[bia.id]).toBeUndefined();
});

it("restringe a foto aos contatos e exclui o arquivo substituído", async () => {
  const owner = await ownerCookie();
  const leo = await addAndJoin(owner, { name: "Léo", phone: "11987643003" });
  const outsider = await addAndJoin(owner, { name: "João", phone: "11987643004" });
  expect((await upload(leo.cookie, "<svg></svg>")).status).toBe(400);
  expect((await upload(leo.cookie, new Uint8Array(MAX_PHOTO_BYTES + 1))).status).toBe(400);
  const result = await upload(leo.cookie, Uint8Array.from(atob(jpeg), c => c.charCodeAt(0)));
  expect(result.status).toBe(200);
  const { key } = await result.json<{ key: string }>();
  const path = url + "/" + leo.id + "/" + key;
  expect((await call("GET", path)).status).toBe(401);
  expect((await call("GET", path, { cookie: outsider.cookie })).status).toBe(404);
  const image = await exports.default.fetch(new Request(ORIGIN + path, { headers: { cookie: owner } }));
  expect(image.headers.get("content-type")).toBe("image/jpeg");
  expect((await image.arrayBuffer()).byteLength).toBe(atob(jpeg).length);
  expect((await set(leo.cookie, drawingKey(4))).status).toBe(200);
  expect((await call("GET", path, { cookie: owner })).status).toBe(404);
  expect(await env.RECEIPTS.head("avatars/" + leo.id + "/" + key + ".jpg")).toBeNull();
});

// JPEG de teste de 512 × 512, uma única cor.
const jpeg = "/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAIAAgADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCmgJRcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/2Q==";
