/**
 * Identificador aleatório (UUID v4) para despesas e acertos criados no aparelho.
 *
 * `crypto.randomUUID` só existe em página segura (https ou localhost). Aberto
 * por http pelo endereço da rede, ele falta, e a tela inteira quebrava. Os
 * números aleatórios (`getRandomValues`) existem sempre, então montamos o UUID com eles.
 */
export function newGuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
