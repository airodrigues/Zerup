import { createECDH } from "node:crypto";
import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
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
            ADMIN_GROUP_ACCESS: "enabled", // Exercita o modo de observador apenas nos testes.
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
    include: ["test/**/*.test.ts"],
    setupFiles: ["./test/worker/setup.ts"],
  },
});
