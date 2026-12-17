import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellOff, BellRing, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api, mensagemDe } from "./api";
import { InstallButton, useFaixaInstalar, useModoInstalar } from "./instalar";
import { useRefreshLedger } from "./queries";
import { t } from "./strings";
import { useToast } from "./ui/bits";
import { Button } from "./ui/Button";

/**
 * Notificações no celular. Só funcionam em https (ou localhost), com o service
 * worker instalado; no iPhone, só com o app na tela de início.
 */
export type EstadoPush =
  | "carregando"
  /** o servidor não tem as chaves de push: a seção nem aparece */
  | "indisponivel"
  | "sem-suporte"
  | "instalar-primeiro"
  | "bloqueado"
  | "desligado"
  | "ligado";

const DISPENSADO = "zerup-push-dispensado";

const ehIphone = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const temSuporte = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function deBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const iguais = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** O service worker só existe no app compilado; sem ele não há push. */
async function registro(): Promise<ServiceWorkerRegistration | null> {
  if (!temSuporte()) return null;
  const pronto = await navigator.serviceWorker.getRegistration();
  if (pronto) return pronto;
  // na primeira visita o registro ainda está acontecendo: espera um pouco antes de desistir
  return Promise.race([
    navigator.serviceWorker.ready.then((r) => r as ServiceWorkerRegistration | null),
    new Promise<null>((ok) => setTimeout(() => ok(null), 4000)),
  ]);
}

const registrar = (sub: PushSubscription) => api<{ ok: true }>("/push/subscribe", { method: "POST", body: sub.toJSON() });

type Situacao = { estado: Exclude<EstadoPush, "carregando" | "indisponivel">; endpoint: string | null };

async function situacao(): Promise<Situacao> {
  const reg = await registro();
  if (!reg) return { estado: "sem-suporte", endpoint: null };
  if (Notification.permission === "denied") return { estado: "bloqueado", endpoint: null };
  const sub = await reg.pushManager.getSubscription();
  if (sub && Notification.permission === "granted") return { estado: "ligado", endpoint: sub.endpoint };
  return { estado: "desligado", endpoint: null };
}

export function usePush() {
  const qc = useQueryClient();
  const modoInstalar = useModoInstalar();
  const chave = useQuery({
    queryKey: ["push-key"],
    queryFn: () => api<{ publicKey: string | null }>("/push/key"),
    staleTime: 60 * 60 * 1000,
  });
  const local = useQuery({ queryKey: ["push-local"], queryFn: situacao, staleTime: 0, gcTime: 0 });
  const reler = () => qc.invalidateQueries({ queryKey: ["push-local"] });

  const ligar = useMutation({
    mutationFn: async (pedido: Promise<NotificationPermission>) => {
      const permissao = await pedido;
      const publica = chave.data?.publicKey;
      const reg = await registro();
      if (!publica || !reg) throw new Error(t.push.semSuporte);
      if (permissao !== "granted") throw new Error(permissao === "denied" ? t.push.bloqueado : t.push.semPermissao);
      const nossa = deBase64Url(publica);
      let sub = await reg.pushManager.getSubscription();
      const dela = sub?.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
      // assinatura feita com outra chave do servidor não serve mais: refaz
      if (sub && (!dela || !iguais(dela, nossa))) {
        await sub.unsubscribe();
        sub = null;
      }
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: nossa });
      await registrar(sub);
    },
    onSettled: reler,
  });

  const desligar = useMutation({
    mutationFn: async () => {
      const sub = await (await registro())?.pushManager.getSubscription();
      if (!sub) return;
      await api("/push/unsubscribe", { method: "POST", body: { endpoint: sub.endpoint } }).catch(() => undefined);
      await sub.unsubscribe();
    },
    onSettled: reler,
  });

  /**
   * Para chamar direto do toque no botão. O pedido de permissão é a primeira
   * coisa que acontece, sem nenhuma espera antes: o Safari só mostra a
   * pergunta se ela nascer do gesto da pessoa.
   */
  function ligarAgora(opcoes?: { onSuccess?: () => void; onError?: (err: unknown) => void }) {
    let pedido: Promise<NotificationPermission>;
    try {
      pedido = Promise.resolve(Notification.requestPermission());
    } catch (err) {
      pedido = Promise.reject(err);
    }
    ligar.mutate(pedido, opcoes);
  }

  const testar = useMutation({ mutationFn: () => api<{ sent: number }>("/push/test", { method: "POST" }) });

  let estado: EstadoPush;
  if (chave.isPending || local.isPending) estado = "carregando";
  else if (!chave.data?.publicKey) estado = "indisponivel";
  else if (!local.data) estado = "sem-suporte";
  // iPhone no navegador não tem push; instalado, tem
  else if (local.data.estado === "sem-suporte" && ehIphone() && modoInstalar !== "instalado") estado = "instalar-primeiro";
  else estado = local.data.estado;

  return { estado, ligar, ligarAgora, desligar, testar };
}

/**
 * Roda uma vez com o app aberto: confirma no servidor a assinatura deste
 * aparelho (ela fica presa à sessão, e a pessoa pode ter entrado de novo) e
 * atende o toque numa notificação, que pede para abrir uma tela.
 */
export function usePushSync(userId: string) {
  const navigate = useNavigate();
  const refresh = useRefreshLedger();

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const reg = await registro();
      if (!reg || Notification.permission !== "granted") return;
      const sub = await reg.pushManager.getSubscription();
      if (sub && vivo) await registrar(sub).catch(() => undefined);
    })();
    return () => {
      vivo = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const ouvir = (e: MessageEvent) => {
      const d = e.data as { tipo?: string; url?: string } | null;
      if (d?.tipo === "atualizar") void refresh();
      if (d?.tipo === "abrir" && typeof d.url === "string" && d.url.startsWith("/")) navigate(d.url);
    };
    navigator.serviceWorker.addEventListener("message", ouvir);
    return () => navigator.serviceWorker.removeEventListener("message", ouvir);
  }, [navigate, refresh]);
}

/** A seção "Notificações" da Conta. */
export function PushSection() {
  const { estado, ligar, ligarAgora, desligar, testar } = usePush();
  const avisar = useToast();
  if (estado === "carregando" || estado === "indisponivel") return null;
  const erro = (err: unknown) => avisar(err instanceof Error && !("status" in err) ? err.message : mensagemDe(err), { erro: true });

  return (
    <div className="pagina__bloco secao">
      <h3>{t.push.titulo}</h3>
      {estado === "ligado" ? (
        <>
          <p className="pequeno texto-2">{t.push.ligadas}</p>
          <div className="linha-acoes">
            <Button
              variante="contorno"
              icone={<Send />}
              ocupado={testar.isPending}
              onClick={() => testar.mutate(undefined, { onSuccess: () => avisar(t.push.testeEnviado), onError: erro })}
            >
              {t.push.testar}
            </Button>
            <Button variante="quieto" icone={<BellOff />} ocupado={desligar.isPending} onClick={() => desligar.mutate(undefined, { onError: erro })}>
              {t.push.desligar}
            </Button>
          </div>
        </>
      ) : estado === "desligado" ? (
        <>
          <p className="pequeno texto-2">{t.push.convite}</p>
          <div className="linha-acoes">
            <Button icone={<BellRing />} ocupado={ligar.isPending} onClick={() => ligarAgora({ onSuccess: () => avisar(t.push.ligou), onError: erro })}>
              {t.push.ligar}
            </Button>
          </div>
        </>
      ) : estado === "instalar-primeiro" ? (
        <>
          <p className="pequeno texto-2">{t.push.instalarPrimeiro}</p>
          <div className="linha-acoes">
            <InstallButton variante="contorno" />
          </div>
        </>
      ) : (
        <p className="pequeno texto-2">{estado === "bloqueado" ? t.push.bloqueado : t.push.semSuporte}</p>
      )}
    </div>
  );
}

/** Convite na página inicial para ligar as notificações; aparece só onde dá para ligar com um toque. */
export function PushCard() {
  const { estado, ligar, ligarAgora } = usePush();
  const avisar = useToast();
  const instalando = useFaixaInstalar();
  const [dispensado, setDispensado] = useState(() => {
    try {
      return localStorage.getItem(DISPENSADO) === "1";
    } catch {
      return false;
    }
  });
  // um convite de cada vez: primeiro instalar, depois as notificações
  if (estado !== "desligado" || dispensado || instalando) return null;

  function dispensar() {
    setDispensado(true);
    try {
      localStorage.setItem(DISPENSADO, "1");
    } catch {
      // sem armazenamento, o convite volta na próxima visita
    }
  }

  return (
    <aside className="pagina__bloco">
      <div className="via-instalar via-instalar--aviso">
        <div>
          <p className="via-instalar__titulo">{t.push.cartaoTitulo}</p>
          <p className="via-instalar__texto">{t.push.convite}</p>
        </div>
        <div className="linha-acoes">
          <Button
            icone={<BellRing />}
            ocupado={ligar.isPending}
            onClick={() =>
              ligarAgora({
                onSuccess: () => avisar(t.push.ligou),
                onError: (err) => avisar(err instanceof Error && !("status" in err) ? err.message : mensagemDe(err), { erro: true }),
              })
            }
          >
            {t.push.ligar}
          </Button>
          <Button variante="quieto" onClick={dispensar}>
            {t.instalarApp.agoraNao}
          </Button>
        </div>
      </div>
    </aside>
  );
}
