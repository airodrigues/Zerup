import { createECDH } from "node:crypto";
import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineProject, defineConfig } from "vitest/config";

/** `demo` liga os códigos simulados. Sem ele, os testes exercitam os caminhos que só existem no ar. */
const project = (name: string, include: string[], demo: boolean) => defineProject({
  define: { __ZERUP_TEST__: String(demo) },
  plugins: [
    cloudflareTest(async () => {
      const vapid = createECDH("prime256v1");
      vapid.generateKeys();
      const migrations = await readD1Migrations(path.join(import.meta.dirname, "drizzle"));
      return {
        wrangler: { configPath: "./wrangler.jsonc" },
        // os testes nunca falam com a Cloudflare: o modelo de visão é trocado por TEST_RECEIPT_REPLY
        remoteBindings: false,
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            SETUP_TOKEN: "test-setup-token",
            PASSKEY_ORIGIN: "https://zerup.test",
            PBKDF2_ITERS: "1000",
            VAPID_PUBLIC_KEY: vapid.getPublicKey().toString("base64url"),
            VAPID_PRIVATE_KEY: Buffer.from(vapid.getPrivateKey().toString("hex").padStart(64, "0"), "hex").toString("base64url"),
            VAPID_SUBJECT: "https://zerup.test",
            // resposta fixa no lugar do modelo de visão, para testar a rota sem rede
            TEST_RECEIPT_REPLY:
              '```json\n{"merchant":"Padaria Central","date":"28/11/2026","total":25.5,"items":[{"name":"Pão","amount":10},{"name":"Café","amount":15.5}],"adjustments":[]}\n```',
          },
        },
      };
    }),
  ],
  test: {
    name,
    include,
    setupFiles: ["./test/worker/setup.ts"],
  },
});

export default defineConfig({
  test: {
    projects: [
      project("app", ["test/shared/**/*.test.ts", "test/worker/**/*.test.ts"], true),
      project("producao", ["test/production/**/*.test.ts"], false),
    ],
  },
});
