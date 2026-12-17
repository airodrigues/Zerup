import { dehydrate, hydrate, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { del, get, set } from "idb-keyval";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ExpenseInput } from "../shared/schemas";
import { api, ApiError } from "./api";
import { enqueue, flush, type OutboxStore, type Pending, type SendResult } from "../shared/outbox";
import { useRefreshLedger } from "./queries";
import { t } from "./strings";
import { useToast } from "./ui/bits";

const CACHE_KEY = "zerup-cache-v1";
const OUTBOX_KEY = "zerup-outbox-v1";
const UM_DIA = 24 * 60 * 60 * 1000;

/* ---------- Leitura offline: o que já foi visto fica guardado no aparelho ---------- */

/** Restaura o cache salvo. Chamado uma vez, antes de montar o app. */
export async function restaurarCache(qc: QueryClient): Promise<void> {
  try {
    const salvo = await get<{ quando: number; estado: unknown }>(CACHE_KEY);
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
      const estado = dehydrate(qc, {
        // convite e divisão ao vivo são passageiros; o resto é o que a pessoa quer ver sem rede
        shouldDehydrateQuery: (q) =>
          q.state.status === "success" &&
          !["invite", "group-invite", "live", "setup", "passkeys", "pix"].includes(String(q.queryKey[0])) &&
          // "ninguém logado" não é algo a lembrar: só a conta de quem entrou fica guardada
          !(q.queryKey[0] === "me" && q.state.data === null),
      });
      void set(CACHE_KEY, { quando: Date.now(), estado }).catch(() => undefined);
    }, 1500);
  });
}

export async function limparCacheLeitura(): Promise<void> {
  await del(CACHE_KEY).catch(() => undefined);
}

/** Ao sair da conta, nada da sessão anterior fica no aparelho. */
export async function limparDadosLocais(): Promise<void> {
  await Promise.all([del(CACHE_KEY), del(OUTBOX_KEY)]).catch(() => undefined);
}

/* ---------- Escrita offline: fila de despesas ---------- */

const store: OutboxStore = {
  read: async () => (await get<Pending[]>(OUTBOX_KEY).catch(() => undefined)) ?? [],
  write: async (items) => {
    await set(OUTBOX_KEY, items).catch(() => undefined);
  },
};

const AVISO = "zerup:fila";

/** Guarda uma despesa para enviar quando a conexão voltar. */
export async function guardarParaDepois(body: ExpenseInput): Promise<void> {
  await enqueue(store, body);
  window.dispatchEvent(new Event(AVISO));
}

async function enviar(body: ExpenseInput): Promise<SendResult> {
  try {
    await api("/expenses", { body });
    return "sent";
  } catch (err) {
    if (err instanceof ApiError && (err.code === "network" || err.status >= 500 || err.status === 401)) return "offline";
    return "rejected";
  }
}

/**
 * Mantém a fila andando: tenta enviar ao abrir o app, quando a conexão volta e
 * de tempos em tempos. Devolve quantas despesas ainda esperam.
 */
export function useOutbox(): number {
  const [pendentes, setPendentes] = useState(0);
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
    } finally {
      enviando.current = false;
    }
  }, []);

  const rodar = useCallback(async () => {
    const antes = (await store.read()).length;
    if (antes === 0) {
      setPendentes(0);
      return;
    }
    if (!navigator.onLine) {
      setPendentes(antes);
      return;
    }
    const r = await flush(store, enviar);
    setPendentes(r.left);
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

  return pendentes;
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
