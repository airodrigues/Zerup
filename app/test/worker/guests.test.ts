import { it, expect } from "vitest";
import { call, ownerCookie, addAndJoin } from "./helpers";

it("o QR individual limita a marcação, oculta os demais participantes e admite revogação", async () => {
  const cookie = await ownerCookie();
  const payerId = (await call("GET", "/api/me", { cookie })).body.user.id;
  const friend = await addAndJoin(cookie, { name: "Ana", phone: "11992009998" });
  const seat = (await call("POST", "/api/people", { cookie, body: { name: "Visitante" } })).body.person.id;
  const { state } = (
    await call("POST", "/api/live", {
      cookie,
      body: {
        title: "Mesa",
        date: "2026-12-17",
        currencyCode: "BRL",
        payerId,
        friendIds: [friend.id, seat],
        items: [{ name: "Suco", amountMinor: 950 }],
      },
    })
  ).body;
  const link = (who: string, target = seat, revoke = false) =>
    call("POST", "/api/guest/link", { cookie: who, body: { id: state.id, seat: target, revoke } });
  expect((await link(friend.cookie)).status).toBe(403);
  expect((await link(cookie, friend.id)).status).toBe(403);
  const token = (await link(cookie)).body.token;
  const claim = { itemId: state.items[0].id, on: true };
  const bill = (body: unknown) => call("POST", "/api/guest/bill", { body });
  expect((await bill({ token, claim: { ...claim, userId: payerId } })).status).toBe(400);
  const result = await bill({ token, claim });
  expect(result.body.total).toBe(950);
  expect(JSON.stringify(result.body)).not.toContain(friend.id);
  const next = (await link(cookie)).body.token;
  expect((await bill({ token })).status).toBe(410);
  await link(cookie, seat, true);
  expect((await bill({ token: next })).status).toBe(410);
  const last = (await link(cookie)).body.token;
  expect((await call("POST", "/api/live/" + state.id + "/close", { cookie })).status).toBe(200);
  expect((await bill({ token: last })).status).toBe(410);
});
