import { tr } from "../shared/locale";
import { dehydrate, hydrate, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { del, get, set } from "idb-keyval";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ExpenseInput } from "../shared/schemas";
import { api, ApiError, mensagemDe } from "./api";
import { discard, enqueue, flush, retry, type OutboxStore, type Pending, type SendResult } from "../shared/outbox";
import { useRefreshLedger } from "./queries";
import { t } from "./strings";
import { useToast } from "./ui/bits";

const CACHE_KEY = "zerup-cache-v2:";
const ACTIVE = "zerup-cache-account";
const outboxKey = (id: string) => "zerup-outbox-v2:" + id;
const UM_DIA = 24 * 60 * 60 * 1000;

/* ---------- Leitura offline: o que já foi visto fica guardado no aparelho ---------- */

/** Restaura o cache salvo. Chamado uma vez, antes de montar o app. */
export async function restaurarCache(qc: QueryClient): Promise<void> {
  try {
    await del("zerup-cache-v1");
    const account = await get<string>(ACTIVE);
    if (!account) return;
    const salvo = await get<{ quando: number; estado: unknown }>(CACHE_KEY + account);
    // cache velho demais mais atrapalha que ajuda: saldo de uma semana atrás engana
    if (salvo && Date.now() - salvo.quando < 7 * UM_DIA) hydrate(qc, salvo.estado as never);
  } catch {
    /* navegador sem IndexedDB (aba anônima): o app funciona, só não lê offline */
  }
}

/** Passa a gravar o cache a cada mudança, com um intervalo para não gravar a cada tecla. */
export function manterCache(qc: QueryClient): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  qc.getQueryCache().subscribe(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const account = qc.getQueryData<{id:string}>(["me"])?.id;
      if (!account) return;
      const estado = dehydrate(qc, {
        // convite e divisão ao vivo são passageiros; o resto é o que a pessoa quer ver sem rede
        shouldDehydrateQuery: (q) =>
          q.state.status === "success" &&
          !["invite", "group-invite", "live", "setup", "passkeys", "pix", "payment-reports","access-options","erase-plan"].includes(String(q.queryKey[0])) &&
          // "ninguém logado" não é algo a lembrar: só a conta de quem entrou fica guardada
          !(q.queryKey[0] === "me" && q.state.data === null),
      });
      void set(CACHE_KEY + account, { quando: Date.now(), estado }).then(() => {
        if (qc.getQueryData<{id:string}>(["me"])?.id === account) return set(ACTIVE,account);
      }).catch(() => undefined);
    }, 1500);
  });
}

export async function limparCacheLeitura(): Promise<void> {
  const account = await get<string>(ACTIVE).catch(() => undefined);
  await del(ACTIVE).catch(() => undefined);
  if (account) await del(CACHE_KEY + account).catch(() => undefined);
}

/** A fila privada da conta continua disponível após nova autenticação. */
export async function limparDadosLocais(): Promise<void> {
  await limparCacheLeitura();
}

/* ---------- Escrita offline: fila de despesas ---------- */

function storeFor(userId: string): OutboxStore {
  const key = outboxKey(userId);
  return {
    read: async () => (await get<Pending[]>(key)) ?? [],
    write: items => set(key, items),
  };
}

export async function temPendencias(userId: string) {
  return (await storeFor(userId).read()).length > 0;
}

const AVISO = "zerup:fila";

/** Guarda uma despesa para enviar quando a conexão voltar. */
export async function guardarParaDepois(userId:string, body: ExpenseInput): Promise<void> {
  await enqueue(storeFor(userId), body);
  window.dispatchEvent(new Event(AVISO));
}

async function enviar(userId:string, body: ExpenseInput): Promise<SendResult> {
  try {
    await api("/expenses", { body, account: userId });
    return "sent";
  } catch (err) {
    // sessão vencida, outra conta na aba ou excesso de pedidos passam: a despesa segue na fila
    if (err instanceof ApiError && (err.code === "network" || err.status >= 500 || [401, 408, 412, 423, 429].includes(err.status))) return "offline";
    return { rejected: mensagemDe(err) };
  }
}

/**
 * Mantém a fila andando: tenta enviar ao abrir o app, quando a conexão volta e
 * de tempos em tempos. Devolve o que ainda está guardado: a caminho ou recusado.
 */
export function useOutbox(userId: string) {
  const [fila, setFila] = useState<Pending[]>([]);
  const enviando = useRef(false);
  const refresh = useRefreshLedger();
  const avisar = useToast();
  const qc = useQueryClient();

  const tentar = useCallback(async () => {
    // um envio de cada vez: dois ao mesmo tempo mandariam a mesma despesa em paralelo
    if (enviando.current) return;
    enviando.current = true;
    try {
      await rodar();
    } catch {
      avisar(tr("Não foi possível acessar a fila local.", "Cannot access the local queue."), { erro:true });
    } finally {
      enviando.current = false;
    }
  }, [userId]);

  const rodar = useCallback(async () => {
    const store = storeFor(userId);
    const antes = await store.read();
    if (!navigator.onLine || !antes.some((p) => !p.error)) {
      setFila(antes);
      return;
    }
    const r = await flush(store, body => enviar(userId, body));
    setFila(await store.read());
    if (r.sent > 0) {
      avisar(t.offline.enviadas(r.sent));
      void refresh();
    }
    for (const p of r.rejected) avisar(t.offline.recusada(p.body.description), { erro: true });
  }, [avisar, refresh]);

  useEffect(() => {
    void tentar();
    const aoVoltar = () => {
      void tentar();
      void qc.invalidateQueries();
    };
    const timer = setInterval(() => void tentar(), 30_000);
    window.addEventListener("online", aoVoltar);
    window.addEventListener(AVISO, tentar);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", aoVoltar);
      window.removeEventListener(AVISO, tentar);
    };
  }, [tentar, qc]);

  const mexer = async (acao: typeof retry, guid: string) => {
    await acao(storeFor(userId), guid);
    window.dispatchEvent(new Event(AVISO));
  };
  return {
    esperando: fila.filter((p) => !p.error).length,
    recusadas: fila.filter((p) => p.error),
    tentarDeNovo: (guid: string) => mexer(retry, guid),
    descartar: (guid: string) => mexer(discard, guid),
  };
}

/** `true` quando o navegador diz que está sem rede. */
export function useSemRede(): boolean {
  const [semRede, setSemRede] = useState(!navigator.onLine);
  useEffect(() => {
    const on = () => setSemRede(false);
    const off = () => setSemRede(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return semRede;
}

export async function esquecerConta(id:string) {
  await Promise.all([del(CACHE_KEY+id),del(outboxKey(id))]);
  await limparCacheLeitura();
}
