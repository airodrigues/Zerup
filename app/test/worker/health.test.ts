import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("GET /api/health responde ok e alcança o banco", async () => {
  const res = await exports.default.fetch("https://zerup.test/api/health");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, db: true });
});
