import { afterEach, describe, expect, it, vi } from "vitest";
import { newGuid } from "../../src/shared/guid";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("newGuid", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("gera UUID v4", () => {
    expect(newGuid()).toMatch(UUID_V4);
  });

  it("funciona onde crypto.randomUUID não existe (página aberta por http)", () => {
    const real = crypto;
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array<ArrayBuffer>) => real.getRandomValues(a) });
    expect((crypto as { randomUUID?: unknown }).randomUUID).toBeUndefined();
    const a = newGuid();
    const b = newGuid();
    expect(a).toMatch(UUID_V4);
    expect(b).toMatch(UUID_V4);
    expect(a).not.toBe(b);
  });
});
