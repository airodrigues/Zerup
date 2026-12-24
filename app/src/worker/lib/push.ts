import { encryptNotification, vapidHeaders, type VapidKeys } from "@block65/webcrypto-web-push";
import { and, eq, gt, inArray } from "drizzle-orm";
import { activityNote, type PushNote } from "../../shared/activity-text";
import type { ActivityData, ActivityKind } from "../../shared/schemas";
import type { Db } from "../db/client";
import { pushSubscriptions, sessions, users } from "../db/schema";
import type { Ctx } from "./http";
import { now } from "./ids";

/**
 * Notificações no celular (Web Push). O conteúdo vai cifrado para o serviço de
 * push do navegador (Google, Apple, Mozilla, Microsoft), que só o entrega.
 *
 * Nada aqui pode derrubar a escrita que gerou o aviso: o envio roda depois da
 * resposta (`waitUntil`) e toda falha vira só uma linha de log.
 */

/** O que o envio precisa do pedido em curso. Sem `waitUntil` (cron, testes), o envio é aguardado. */
export type PushCtx = { env: Env; waitUntil?: (p: Promise<unknown>) => void };

export function pushCtx(c: Ctx): PushCtx {
  try {
    const exec = c.executionCtx;
    return { env: c.env, waitUntil: (p) => exec.waitUntil(p) };
  } catch {
    // Hono lança quando não há contexto de execução
    return { env: c.env };
  }
}

/** Termina depois da resposta. A falha precisa ser tratada por quem chama. */
export function inBackground(c: Ctx, work: Promise<unknown>): void {
  pushCtx(c).waitUntil?.(work);
}

type PushEnv = { VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string };

/** As chaves do servidor; `null` enquanto o push não foi configurado. */
export function vapidFrom(env: PushEnv): VapidKeys | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

/**
 * Serviços de push conhecidos. O endereço vem do navegador da pessoa e o
 * servidor faz um POST nele: sem esta lista, daria para apontar o servidor
 * para qualquer endereço da internet.
 */
const HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com"];
const SUFIXOS = [".push.apple.com", ".notify.windows.com", ".push.services.mozilla.com"];

export function allowedEndpoint(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return false;
  const host = url.hostname.toLowerCase();
  return HOSTS.includes(host) || SUFIXOS.some((s) => host.endsWith(s) && host.length > s.length);
}

type Transport = (url: string, init: RequestInit) => Promise<Response>;
const rede: Transport = (url, init) => fetch(url, init);
let transport: Transport = rede;

/** Só para testes: troca a chamada de rede por uma função que anota o que seria enviado. */
export function setPushTransport(t: Transport | null): void {
  transport = t ?? rede;
}

/** Teto de envios por evento: cada envio é uma chamada externa, e o plano gratuito permite 50 por pedido. */
export const MAX_SENDS = 30;
const TTL_SECONDS = 24 * 60 * 60;

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };
export type PushResult = { sent: number; gone: number; failed: number };

/**
 * A assinatura VAPID vale para o serviço de push inteiro (a origem), não para
 * um aparelho: assinar uma vez por origem poupa uma ECDSA por envio.
 */
const assinaturas = new Map<string, { header: string; ate: number }>();

async function autorizacao(sub: Sub, vapid: VapidKeys): Promise<string> {
  const chave = `${new URL(sub.endpoint).origin}|${vapid.publicKey}`;
  const guardada = assinaturas.get(chave);
  if (guardada && guardada.ate > now()) return guardada.header;
  const { headers } = await vapidHeaders({ endpoint: sub.endpoint, expirationTime: null, keys: sub }, vapid);
  // o token vale 12 h; reaproveitamos por 1 h
  assinaturas.set(chave, { header: headers.authorization, ate: now() + 60 * 60 * 1000 });
  return headers.authorization;
}

async function sendOne(sub: Sub, corpo: Uint8Array, vapid: VapidKeys): Promise<"sent" | "gone" | "failed"> {
  try {
    const body = await encryptNotification({ endpoint: sub.endpoint, expirationTime: null, keys: sub }, corpo);
    const res = await transport(sub.endpoint, {
      method: "POST",
      headers: {
        authorization: await autorizacao(sub, vapid),
        ttl: String(TTL_SECONDS),
        urgency: "high",
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
      },
      body,
    });
    if (res.status === 404 || res.status === 410) return "gone";
    if (res.status >= 200 && res.status < 300) return "sent";
    console.error("push recusado", res.status, new URL(sub.endpoint).hostname);
    return "failed";
  } catch (err) {
    console.error("falha ao enviar push", err);
    return "failed";
  }
}

/** Envia a mesma notificação a um conjunto de assinaturas e apaga as que o serviço diz que morreram. */
export async function sendToSubs(env: PushEnv, db: Db, subs: Sub[], note: PushNote): Promise<PushResult> {
  const out: PushResult = { sent: 0, gone: 0, failed: 0 };
  const vapid = vapidFrom(env);
  if (!vapid || subs.length === 0) return out;
  const corpo = new TextEncoder().encode(JSON.stringify(note));
  const alvo = subs.slice(0, MAX_SENDS);
  const results = await Promise.all(alvo.map((s) => sendOne(s, corpo, vapid)));
  const mortas: string[] = [];
  results.forEach((r, i) => {
    out[r]++;
    if (r === "gone") mortas.push(alvo[i]!.id);
  });
  if (mortas.length > 0) {
    try {
      await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, mortas));
    } catch (err) {
      console.error("falha ao limpar assinaturas de push", err);
    }
  }
  return out;
}

/**
 * Assinaturas vivas de um conjunto de pessoas. Só conta o aparelho cuja sessão
 * ainda vale: quem saiu da conta (ou teve a senha trocada) para de receber.
 */
export async function subsOf(db: Db, userIds: string[], sessionId?: string): Promise<Sub[]> {
  const ids = [...new Set(userIds)].slice(0, 80);
  if (ids.length === 0) return [];
  return db
    .select({
      id: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .innerJoin(sessions, eq(sessions.id, pushSubscriptions.sessionId))
    .where(
      and(
        inArray(pushSubscriptions.userId, ids),
        // a sessão tem de ser da própria pessoa: assinatura reatribuída não herda sessão alheia
        eq(sessions.userId, pushSubscriptions.userId),
        gt(sessions.expiresAt, now()),
        ...(sessionId ? [eq(pushSubscriptions.sessionId, sessionId)] : []),
      ),
    )
    .limit(MAX_SENDS);
}

/** Notifica os destinatários de um fato do feed. Quem fez a ação não recebe aviso do que ele mesmo fez. */
export async function pushActivity(
  env: Env,
  db: Db,
  fact: {
    actorId: string;
    kind: ActivityKind;
    recipients: Iterable<string>;
    expenseId?: string | null;
    groupId?: string | null;
    data?: ActivityData;
  },
): Promise<PushResult> {
  const nada: PushResult = { sent: 0, gone: 0, failed: 0 };
  if (!vapidFrom(env)) return nada;
  const destinatarios = [...new Set(fact.recipients)].filter((id) => fact.kind === "group_closed" || id !== fact.actorId);
  if (destinatarios.length === 0) return nada;
  const subs = await subsOf(db, destinatarios);
  if (subs.length === 0) return nada;
  const actor = (await db.select({ name: users.name }).from(users).where(eq(users.id, fact.actorId)).limit(1))[0];
  const note = activityNote({ ...fact, actorName: actor?.name ?? "Alguém" });
  return sendToSubs(env, db, subs, note);
}
