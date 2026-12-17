import { and, desc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { requireUser } from "../auth/middleware";
import { pushSubscriptions } from "../db/schema";
import { fail, readBody, type AppEnv } from "../lib/http";
import { newId, now } from "../lib/ids";
import { allowedEndpoint, sendToSubs, subsOf, vapidFrom } from "../lib/push";

export const pushRoutes = new Hono<AppEnv>();

/** Aparelhos por pessoa; acima disso, o mais antigo sai. */
const MAX_PER_USER = 10;

const subscribeSchema = z.object({
  endpoint: z.string().max(1000),
  keys: z.object({
    // base64url sem preenchimento, como o navegador entrega: ponto P-256 (65 bytes) e segredo (16 bytes)
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
});

const unsubscribeSchema = z.object({ endpoint: z.string().max(1000) });

/** A chave pública que o navegador usa para assinar; `null` quando o push não foi configurado. */
pushRoutes.get("/key", requireUser, (c) => c.json({ publicKey: vapidFrom(c.env)?.publicKey ?? null }));

/** Liga as notificações neste aparelho. Repetir a chamada é seguro: o endereço é a chave. */
pushRoutes.post("/subscribe", requireUser, async (c) => {
  if (!vapidFrom(c.env)) fail("unavailable", "As notificações ainda não foram configuradas neste servidor.");
  const body = await readBody(c, subscribeSchema);
  if (!allowedEndpoint(body.endpoint)) {
    // fica no log para dar para acrescentar o serviço à lista, se for um navegador legítimo
    let host = "endereço inválido";
    try {
      host = new URL(body.endpoint).hostname;
    } catch {
      // mantém o texto padrão
    }
    console.warn("serviço de push fora da lista:", host);
    fail("invalid", "Este navegador usa um serviço de notificação que o Zerup não conhece.");
  }
  const db = c.var.db;
  const dono = { userId: c.var.user.id, sessionId: c.var.sessionId, p256dh: body.keys.p256dh, auth: body.keys.auth, createdAt: now() };
  await db
    .insert(pushSubscriptions)
    .values({ id: newId(), endpoint: body.endpoint, ...dono })
    // o mesmo aparelho com outra pessoa logada: a assinatura passa a ser dela
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: dono });
  const extras = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, c.var.user.id))
    .orderBy(desc(pushSubscriptions.createdAt))
    .limit(50)
    .offset(MAX_PER_USER);
  if (extras.length > 0) {
    await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, extras.map((e) => e.id)));
  }
  return c.json({ ok: true });
});

/** Desliga as notificações neste aparelho. */
pushRoutes.post("/unsubscribe", requireUser, async (c) => {
  const body = await readBody(c, unsubscribeSchema);
  await c.var.db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.endpoint, body.endpoint), eq(pushSubscriptions.userId, c.var.user.id)));
  return c.json({ ok: true });
});

/** Manda uma notificação de teste para o aparelho de onde veio o pedido. */
pushRoutes.post("/test", requireUser, async (c) => {
  if (!vapidFrom(c.env)) fail("unavailable", "As notificações ainda não foram configuradas neste servidor.");
  const subs = await subsOf(c.var.db, [c.var.user.id], c.var.sessionId);
  if (subs.length === 0) fail("not_found", "As notificações não estão ligadas neste aparelho.");
  const result = await sendToSubs(c.env, c.var.db, subs, {
    title: "Zerup",
    body: "As notificações estão funcionando neste aparelho.",
    url: "/atividade",
    tag: "teste",
  });
  if (result.sent === 0) fail("unavailable", "O serviço de notificações não aceitou o envio. Desligue, ligue de novo e tente outra vez.");
  return c.json(result);
});
