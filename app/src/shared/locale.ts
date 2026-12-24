/** O inglês ainda mistura textos em português. Enquanto não estiver completo, não é oferecido. */
export const ENGLISH_READY = false;

export const locale = (() => {
  try {
    const storage = (globalThis as { localStorage?: { getItem(key: string): string | null } }).localStorage;
    if (ENGLISH_READY && storage?.getItem("zerup-language") === "en") return "en-US";
  } catch {
    /* idioma padrão */
  }
  return "pt-BR";
})();
export const en = locale === "en-US";
export const tr = (pt: string, english: string) => (en ? english : pt);
