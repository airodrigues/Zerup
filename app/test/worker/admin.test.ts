import { expect, it } from "vitest";
import { call, clearAttempts, OWNER, ownerCookie } from "./helpers";

it.each(["/api/setup/admin","/api/setup/recover","/api/admin/reset-test-data"])("a primeira conta não dispõe de %s",async path => {
  const cookie = await ownerCookie();
  expect((await call("POST",path,{cookie,body:{confirm:"LIMPAR"}})).status).toBe(404);
  expect((await call("GET","/api/me",{cookie})).body.user.isOwner).toBeUndefined();
});

it("aplica o mesmo limite ao conferir o PIN no login e na troca", async () => {
  const cookie = await ownerCookie();
  for (let i = 0; i < 5; i++) {
    const res = await call("POST", "/api/me/password", { cookie, body: { current: "523946", next: "017260", pin: true } });
    expect(res.status).toBe(403);
  }
  expect((await call("POST", "/api/auth/login", { body: OWNER })).status).toBe(423);
  expect((await call("POST", "/api/me/password", { cookie, body: { current: OWNER.password, next: "074351", pin: true } })).status).toBe(423);
  await clearAttempts();
});
