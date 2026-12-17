/**
 * Planilha em CSV que abre direto no Excel em português: separador `;`, vírgula
 * decimal, BOM para os acentos e CRLF entre as linhas.
 */
function cell(value: string | number): string {
  if (typeof value === "number") return String(value).replace(".", ",");
  let s = value;
  // texto digitado por uma pessoa nunca deve ser lido como fórmula pela planilha
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number)[][]): string {
  return "﻿" + rows.map((r) => r.map(cell).join(";") + "\r\n").join("");
}
