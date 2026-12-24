export const locale = (() => {
  try {
    const storage = (globalThis as { localStorage?: { getItem(key: string): string | null } }).localStorage;
    if (storage?.getItem("zerup-language") === "en") return "en-US";
  } catch {
    /* idioma padrão */
  }
  return "pt-BR";
})();
export const en = locale === "en-US";
export const tr = (pt: string, english: string) => (en ? english : pt);
