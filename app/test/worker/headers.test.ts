import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { ORIGIN } from "./helpers";

it.each(["/api/health", "/api/me", "/api/nao-existe"])("a resposta de %s não pode ser embutida, guardada nem interpretada", async (path) => {
  const res = await exports.default.fetch(new Request(ORIGIN + path));
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
  expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
});
