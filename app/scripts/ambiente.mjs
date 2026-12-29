// Segredos e publicação de cada ambiente. Nenhum valor secreto é mostrado no terminal.
// node scripts/ambiente.mjs <segredos|publicar|simular> <homologacao|producao>
import { spawnSync } from "node:child_process";
import { randomBytes, webcrypto } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { destinoDoBuild } from "./publicacao.mjs";

const [, , action, ENV] = process.argv;
if (!["homologacao", "producao"].includes(ENV) || !["segredos", "publicar", "simular"].includes(action)) {
  console.error("Use: node scripts/ambiente.mjs <segredos|publicar|simular> <homologacao|producao>");
  process.exit(1);
}
const app = fileURLToPath(new URL("..", import.meta.url));
const file = app + ".dev.vars." + ENV; // ignorado pelo Git

function run(command, options = {}) {
  console.log("> " + command);
  const { status } = spawnSync(command, {
    cwd: app, shell: true, stdio: [options.input ? "pipe" : "inherit", "inherit", "inherit"],
    input: options.input, env: { ...process.env, ...options.env },
  });
  if (status !== 0) process.exit(status ?? 1);
}

async function segredos() {
  if (!existsSync(file)) {
    const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const publicKey = Buffer.from(await webcrypto.subtle.exportKey("raw", pair.publicKey)).toString("base64url");
    const { d } = await webcrypto.subtle.exportKey("jwk", pair.privateKey);
    const values = { SETUP_TOKEN: randomBytes(24).toString("hex"), OPS_TOKEN: randomBytes(32).toString("hex"), VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: d };
    writeFileSync(file, Object.entries(values).map(([k, v]) => k + "=" + v + "\n").join(""), { flag: "wx", mode: 0o600 });
    console.log("Segredos criados em app/.dev.vars." + ENV);
  }
  const values = Object.fromEntries(readFileSync(file, "utf8").trim().split("\n").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
  run("npx wrangler secret bulk --env " + ENV, { input: JSON.stringify(values) });
}

/** Na publicação manual, conferir a cópia local contra o GitHub. */
function conferirMain() {
  const git = (args) => spawnSync("git", args, { cwd: app, encoding: "utf8" });
  if (git(["fetch", "-q", "origin", "main"]).status !== 0) throw Error("Não foi possível consultar o GitHub.");
  if (git(["status", "--porcelain"]).stdout.trim()) throw Error("Há mudanças sem commit.");
  if (git(["rev-parse", "HEAD"]).stdout !== git(["rev-parse", "origin/main"]).stdout) throw Error("A cópia local não é a main do GitHub.");
}

function publicar(dryRun) {
  const destino = destinoDoBuild(ENV, process.env);
  if (!dryRun && destino === "ignorar") {
    console.log("Publicação ignorada. Configure zerup-homologacao para a branch develop no Workers Builds.");
    return;
  }
  if (ENV === "producao" && !dryRun && destino === "local") conferirMain();
  // sempre recompila: um pacote de `--mode teste` mostra códigos na tela e nunca pode ir para o ar
  run("npm run build", { env: { CLOUDFLARE_ENV: ENV } });
  const { configPath } = JSON.parse(readFileSync(app + ".wrangler/deploy/config.json", "utf8"));
  const output = new URL(configPath, new URL("../.wrangler/deploy/", import.meta.url));
  const config = JSON.parse(readFileSync(output, "utf8"));
  const worker = readFileSync(new URL(config.main, output), "utf8");
  if (config.name !== "zerup-" + ENV) throw Error("Compilação de outro ambiente: " + config.name);
  if (worker.includes("demoCode")) throw Error("A compilação contém códigos simulados.");
  if (dryRun) return run("npx wrangler deploy --dry-run", { env: { CLOUDFLARE_ENV: ENV } });
  run("npx wrangler d1 migrations apply zerup-" + ENV + " --remote --env " + ENV);
  run("npx wrangler deploy", { env: { CLOUDFLARE_ENV: ENV } });
  // O build conectado deve publicar apenas o Worker que o iniciou.
  if (ENV === "producao" && destino === "local") run("npx wrangler deploy -c wrangler.redireciona.jsonc");
}

if (action === "segredos") await segredos();
else publicar(action === "simular");
