/**
 * Registro de diagnóstico: manda para o servidor o que aconteceu num passo que
 * só dá para ver no celular da pessoa (agenda de contatos, erro de tela).
 *
 * Nunca leva dado pessoal: telefones vão só como "formato" (cada dígito vira 9,
 * cada caractere estranho vira o seu código), nomes vão só como tamanho.
 */
export function registrar(evento: string, dados: Record<string, unknown> = {}): void {
  try {
    void fetch("/api/log", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      keepalive: true,
      body: JSON.stringify({ evento, dados: { ...dados, ua: navigator.userAgent.slice(0, 160), instalado: matchMedia("(display-mode: standalone)").matches } }),
    }).catch(() => undefined);
  } catch {
    // diagnóstico nunca pode atrapalhar o uso
  }
}

/** "+55 11 98888‑1111" vira "+99 99 99999<U+2011>9999": mostra o formato sem mostrar o número. */
export function formatoDe(texto: string): string {
  return [...texto.slice(0, 40)]
    .map((ch) => (/\d/.test(ch) ? "9" : /[+\-() .]/.test(ch) ? ch : `<U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}>`))
    .join("");
}

/** Erros que escapam de qualquer tela também ficam registrados. */
export function registrarErrosGlobais(): void {
  window.addEventListener("error", (e) => registrar("erro", { msg: String(e.message).slice(0, 300), onde: `${e.filename?.split("/").pop()}:${e.lineno}` }));
  window.addEventListener("unhandledrejection", (e) => registrar("promessa", { msg: String((e.reason as Error)?.message ?? e.reason).slice(0, 300) }));
}
