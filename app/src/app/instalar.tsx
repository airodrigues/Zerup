import { Download, Share, SquarePlus } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { t } from "./strings";
import { Button } from "./ui/Button";
import { Sheet } from "./ui/Sheet";

/**
 * Instalação do app na tela inicial.
 *
 * - Chrome, Edge e Samsung (Android e computador) avisam com `beforeinstallprompt`
 *   que dá para instalar; guardamos o aviso e o botão abre a janela do sistema.
 * - iPhone e iPad não têm essa janela: lá o botão abre o passo a passo
 *   (Compartilhar, Adicionar à Tela de Início).
 * - Nos demais navegadores, o botão explica onde fica a opção no menu.
 */
type Convite = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
export type ModoInstalar = "instalado" | "pronto" | "iphone" | "manual";

const DISPENSADO = "zerup-instalar-dispensado";

let convite: Convite | null = null;
let instalado = false;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

const ehIphone = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

if (typeof window !== "undefined") {
  const aberto = window.matchMedia("(display-mode: standalone)");
  instalado = aberto.matches || (navigator as { standalone?: boolean }).standalone === true;
  aberto.addEventListener("change", (e) => {
    instalado = e.matches;
    avisar();
  });
  // o navegador dispara isto cedo, antes de a tela existir: por isso fica no módulo
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    convite = e as Convite;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    convite = null;
    instalado = true;
    avisar();
  });
}

function modoAtual(): ModoInstalar {
  if (instalado) return "instalado";
  if (convite) return "pronto";
  return ehIphone() ? "iphone" : "manual";
}

export function useModoInstalar(): ModoInstalar {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    modoAtual,
    () => "manual" as ModoInstalar,
  );
}

let dispensado = false;
try {
  dispensado = localStorage.getItem(DISPENSADO) === "1";
} catch {
  // sem armazenamento, a faixa volta a cada visita
}

/** A faixa de instalar está na tela? O convite de notificações espera a vez dele. */
export function useFaixaInstalar(): boolean {
  const modo = useModoInstalar();
  const fechada = useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => dispensado,
    () => false,
  );
  // em computador sem a janela de instalação do navegador, a faixa só atrapalharia
  const celular = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  if (modo === "instalado" || fechada) return false;
  return modo !== "manual" || celular;
}

/** Botão de instalar. Some sozinho quando o app já está instalado. */
export function InstallButton({ variante, largo }: { variante?: "contorno" | "quieto"; largo?: boolean }) {
  const modo = useModoInstalar();
  const [ajuda, setAjuda] = useState(false);
  if (modo === "instalado") return null;

  async function instalar() {
    if (!convite) {
      setAjuda(true);
      return;
    }
    const usado = convite;
    // o aviso do navegador só vale uma vez
    convite = null;
    try {
      await usado.prompt();
      await usado.userChoice;
    } catch {
      setAjuda(true);
    }
    avisar();
  }

  return (
    <>
      <Button variante={variante} largo={largo} icone={<Download />} onClick={() => void instalar()}>
        {t.instalarApp.botao}
      </Button>
      <Sheet aberta={ajuda} aoFechar={() => setAjuda(false)} titulo={t.instalarApp.botao}>
        <div className="pilha">
          {modo === "iphone" ? (
            <>
              <ol className="passos">
                <li>
                  <Share aria-hidden="true" />
                  <span>{t.instalarApp.iphone1}</span>
                </li>
                <li>
                  <SquarePlus aria-hidden="true" />
                  <span>{t.instalarApp.iphone2}</span>
                </li>
                <li>
                  <Download aria-hidden="true" />
                  <span>{t.instalarApp.iphone3}</span>
                </li>
              </ol>
              <p className="pequeno texto-2">{t.instalarApp.iphoneNota}</p>
            </>
          ) : (
            <p>{t.instalarApp.manual}</p>
          )}
          <p className="pequeno texto-2">{t.instalarApp.depois}</p>
          <Button largo onClick={() => setAjuda(false)}>
            {t.instalarApp.entendi}
          </Button>
        </div>
      </Sheet>
    </>
  );
}

/** A faixa da página inicial: convida a instalar e pode ser dispensada. */
export function InstallCard() {
  const visivel = useFaixaInstalar();
  if (!visivel) return null;

  function dispensar() {
    dispensado = true;
    avisar();
    try {
      localStorage.setItem(DISPENSADO, "1");
    } catch {
      // sem armazenamento, a faixa volta na próxima visita
    }
  }

  return (
    <aside className="pagina__bloco">
      <div className="via-instalar">
        <div>
          <p className="via-instalar__titulo">{t.instalarApp.titulo}</p>
          <p className="via-instalar__texto">{t.instalarApp.texto}</p>
        </div>
        <div className="linha-acoes">
          <InstallButton />
          <Button variante="quieto" onClick={dispensar}>
            {t.instalarApp.agoraNao}
          </Button>
        </div>
      </div>
    </aside>
  );
}
