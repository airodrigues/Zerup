import { useSyncExternalStore } from "react";

/**
 * Tema do app. Na primeira vez acompanha o aparelho; depois vale o que a pessoa escolheu,
 * guardado no navegador deste aparelho. "auto" segue o aparelho. A mesma chave é lida por um script em `index.html`,
 * antes de qualquer estilo, para a tela não piscar na cor errada ao abrir.
 */
export type Tema = "auto" | "claro" | "escuro";

const CHAVE = "zerup-tema";
const fundo = { claro: "#f6f3ec", escuro: "#141311" };

export function lerTema(): Tema {
  try {
    const salvo = localStorage.getItem(CHAVE);
    return salvo === "escuro" || salvo === "claro" ? salvo : "auto";
  } catch {
    return "auto";
  }
}

// O tema é um só para a tela inteira: o botão da casca e o seletor da Conta leem daqui.
let atual: Tema = typeof window === "undefined" ? "claro" : lerTema();
const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
};

export function aplicarTema(tema: Tema): void {
  atual = tema;
  document.documentElement.style.removeProperty("background-color");
  const raiz = document.documentElement;
  if (tema === "auto") delete raiz.dataset.tema;
  else raiz.dataset.tema = tema;
  try {
    localStorage.setItem(CHAVE, tema);
  } catch {
    /* sem armazenamento (aba anônima): o tema vale até fechar */
  }
  // a cor da barra do navegador acompanha: cada <meta> guarda a cor original do seu modo
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const ehEscuro = meta.media.includes("dark");
    const cor = tema === "auto" ? fundo[ehEscuro ? "escuro" : "claro"] : fundo[tema];
    meta.content = cor;
  }
  ouvintes.forEach((f) => f());
}

export function useTema(): [Tema, (tema: Tema) => void] {
  const tema = useSyncExternalStore(assinar, () => atual, () => "claro" as Tema);
  return [tema, aplicarTema];
}

const aparelhoEscuro = () => window.matchMedia("(prefers-color-scheme: dark)");

/** A tela está escura agora? Em "auto", quem decide é o aparelho. */
export function useEscuro(): boolean {
  const [tema] = useTema();
  const doAparelho = useSyncExternalStore(
    (f) => {
      const mq = aparelhoEscuro();
      mq.addEventListener("change", f);
      return () => mq.removeEventListener("change", f);
    },
    () => aparelhoEscuro().matches,
    () => false,
  );
  return tema === "escuro" || (tema === "auto" && doAparelho);
}
