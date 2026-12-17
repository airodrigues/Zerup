import { useSyncExternalStore } from "react";

/**
 * Alternância de layout do app. "comanda" é o padrão contemporâneo; "pulso" preserva
 * integralmente o layout anterior para eventual troca no painel de administrador.
 */
export type Layout = "comanda" | "pulso";

const CHAVE = "zerup-layout";

export function lerLayout(): Layout {
  try {
    return localStorage.getItem(CHAVE) === "pulso" ? "pulso" : "comanda";
  } catch {
    return "comanda";
  }
}

let atual: Layout = typeof window === "undefined" ? "comanda" : lerLayout();
const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
};

export function aplicarLayout(layout: Layout): void {
  atual = layout;
  document.documentElement.dataset.layout = layout;
  try {
    localStorage.setItem(CHAVE, layout);
  } catch {
    /* sem armazenamento (aba anônima): o layout vale até fechar */
  }
  ouvintes.forEach((f) => f());
}

export function useLayout(): [Layout, (layout: Layout) => void] {
  const layout = useSyncExternalStore(assinar, () => atual, () => "comanda" as Layout);
  return [layout, aplicarLayout];
}
