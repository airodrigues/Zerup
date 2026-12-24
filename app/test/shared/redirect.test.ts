import { expect, it } from "vitest";
import redirect from "../../src/redirect";

it("o .com leva ao .app com o mesmo caminho, inclusive em um convite", () => {
  const go = (url: string) => {
    const res = redirect.fetch(new Request(url));
    return [res.status, res.headers.get("location")];
  };
  expect(go("https://zerup.plumabyte.com/convite/abc123?x=1")).toEqual([302, "https://zerup.plumabyte.app/convite/abc123?x=1"]);
  expect(go("http://zerup.plumabyte.com:8080//outro.exemplo/")).toEqual([302, "https://zerup.plumabyte.app//outro.exemplo/"]);
});
