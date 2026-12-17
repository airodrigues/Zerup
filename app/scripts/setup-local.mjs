import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const file = new URL("../.dev.vars", import.meta.url);
try {
  writeFileSync(file, "SETUP_TOKEN=" + randomBytes(24).toString("hex") + "\n", { flag: "wx", mode: 0o600 });
  console.log("Código de instalação criado em app/.dev.vars.");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log("Arquivo .dev.vars existente preservado.");
}
