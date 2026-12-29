import assert from "node:assert/strict";
import test from "node:test";
import { destinoDoBuild } from "./publicacao.mjs";

const build = (branch) => ({
  WORKERS_CI: "1", WORKERS_CI_BRANCH: branch, WORKERS_CI_COMMIT_SHA: "a".repeat(40),
});

test("cada branch publica apenas no ambiente correspondente", () => {
  assert.equal(destinoDoBuild("producao", build("main")), "cloudflare");
  assert.equal(destinoDoBuild("homologacao", build("develop")), "cloudflare");
  assert.equal(destinoDoBuild("homologacao", build("main")), "ignorar");
  assert.throws(() => destinoDoBuild("producao", build("develop")));
  for (const ambiente of ["producao", "homologacao"]) {
    assert.throws(() => destinoDoBuild(ambiente, build("feature")));
    assert.throws(() => destinoDoBuild(ambiente, build(undefined)));
    assert.throws(() => destinoDoBuild(ambiente, { WORKERS_CI: "1" }));
    assert.equal(destinoDoBuild(ambiente, {}), "local");
  }
});
