import { expect, it } from "vitest";
import { call } from "../worker/helpers";

it("com envio de e-mail, o primeiro acesso já é o cadastro, sem código de instalação", async () => {
  expect((await call("GET", "/api/setup/status")).body).toEqual({ needsSetup: false });
});
