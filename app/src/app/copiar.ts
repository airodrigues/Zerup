/**
 * Copia um texto para a área de transferência.
 *
 * `navigator.clipboard` só existe em página segura (https ou localhost). Fora
 * disso usamos o caminho antigo: um campo de texto invisível, selecionado e
 * copiado com `execCommand`. Devolve se copiou de fato.
 */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // sem permissão ou sem foco: tenta o outro caminho
  }
  try {
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.setAttribute("readonly", "");
    campo.style.position = "fixed";
    campo.style.top = "0";
    campo.style.opacity = "0";
    // dentro da folha modal aberta, se houver: fora dela o campo não recebe foco
    const dono = document.activeElement?.closest("dialog[open]") ?? document.querySelector("dialog[open]") ?? document.body;
    dono.appendChild(campo);
    campo.focus();
    campo.select();
    campo.setSelectionRange(0, texto.length);
    const ok = document.execCommand("copy");
    campo.remove();
    return ok;
  } catch {
    return false;
  }
}
