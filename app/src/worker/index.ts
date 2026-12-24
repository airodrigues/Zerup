import { privacy } from "./routes/privacy";
import { ops } from "./routes/ops";
import { emailCodes, counters, guestLinks } from "./db/schema";
import { lt } from "drizzle-orm";
import { guestRoutes } from "./routes/guests";
import { access } from "./routes/access";
import { google } from "./routes/google";
import { avatarRoutes } from "./routes/avatars";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { sameOriginWrites } from "./auth/middleware";
import { getDb } from "./db/client";
import { HttpError, type AppEnv } from "./lib/http";
import { authRoutes } from "./routes/auth";
import { balanceRoutes } from "./routes/balances";
import { collabRoutes } from "./routes/collab";
import { expenseRoutes, paymentRoutes } from "./routes/expenses";
import { extraRoutes } from "./routes/extras";
import { runRecurrences, todayInBrazil } from "./lib/recurrence";
import { groupRoutes } from "./routes/groups";
import { liveRoutes, liveStub } from "./routes/live";
import { readSession } from "./auth/session";
import { inviteRoutes } from "./routes/invites";
import { meRoutes } from "./routes/me";
import { peopleRoutes } from "./routes/people";
import { pushRoutes } from "./routes/push";
import { passkeyRoutes } from "./routes/passkeys";
import { setupRoutes } from "./routes/setup";

const api = new Hono<AppEnv>();

// As páginas recebem os cabeçalhos de public/_headers; a API nunca é página nem recurso de outro site.
api.use(secureHeaders({ contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] }, xFrameOptions: "DENY" }));
api.use(async (c, next) => {
  c.set("db", getDb(c.env));
  await next();
  // respostas da API nunca ficam em cache de navegador nem de service worker
  c.header("cache-control", "no-store");
});
api.use(sameOriginWrites);

api.get("/health", async (c) => {
  await c.var.db.run(sql`select 1`);
  return c.json({ ok: true, db: true });
});

api.route("/setup", setupRoutes);
api.route("/privacy", privacy);
api.route("/ops", ops);
api.route("/access", access);
api.route("/google", google);
api.route("/auth", authRoutes);
api.route("/passkeys", passkeyRoutes);
api.route("/avatars", avatarRoutes);
api.route("/me", meRoutes);
api.route("/people", peopleRoutes);
api.route("/invites", inviteRoutes);
api.route("/groups", groupRoutes);
api.route("/expenses", expenseRoutes);
api.route("/payments", paymentRoutes);
api.route("/", balanceRoutes);
api.route("/", collabRoutes);
api.route("/guest", guestRoutes);
api.route("/live", liveRoutes);
api.route("/push", pushRoutes);
api.route("/", extraRoutes);

const app = new Hono<AppEnv>();

app.notFound((c) => c.json({ error: "not_found", message: "Rota não encontrada." }, 404));

app.onError((err, c) => {
  if (err instanceof HttpError) {
    return c.json({ error: err.code, message: err.message, ...err.extra }, err.status);
  }
  console.error(err);
  return c.json({ error: "internal", message: "Algo deu errado. Tente de novo." }, 500);
});

/**
 * Conexão WebSocket da divisão ao vivo. Fica fora do grupo `api` porque uma resposta
 * 101 não pode ter cabeçalhos alterados depois. Só participante conecta, e a conexão
 * é somente leitura: toda escrita passa pelas rotas HTTP.
 */
app.get("/api/live/:id/ws", async (c) => {
  c.set("db", getDb(c.env));
  const session = await readSession(c);
  if (!session) return c.json({ error: "unauthorized" }, 401);
  const stub = liveStub(c.env, c.req.param("id"));
  const state = await stub.getState();
  if (!state || !state.participants.some((p) => p.id === session.user.id)) return c.json({ error: "not_found" }, 404);
  return stub.fetch(c.req.raw);
});

app.route("/api", api);

export default {
  fetch: app.fetch,
  /** Cron diário: gera as ocorrências vencidas das despesas recorrentes. */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const db = getDb(env);
    ctx.waitUntil(db.batch([
      db.delete(emailCodes).where(lt(emailCodes.expiresAt,Date.now())),
      db.delete(counters).where(lt(counters.expiresAt,Date.now())),
      db.delete(guestLinks).where(lt(guestLinks.expiresAt,Date.now())),
    ]));
    ctx.waitUntil(runRecurrences(env, todayInBrazil()));
  },
} satisfies ExportedHandler<Env>;

export { LiveSplit } from "./live/LiveSplit";
