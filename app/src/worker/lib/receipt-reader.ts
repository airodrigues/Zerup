import { extractJson, normalizeReceipt, RECEIPT_PROMPT, RECEIPT_SCHEMA, type ReceiptSuggestion } from "../../shared/receipt";
import { fail } from "./http";

/** Modelo de visão do Workers AI usado quando `RECEIPT_MODEL` não está definido. */
const DEFAULT_MODEL = "@cf/qwen/qwen3.8-27b";

type Extras = { AI?: { run(model: string, input: unknown): Promise<unknown> }; RECEIPT_MODEL?: string; TEST_RECEIPT_REPLY?: string };

function toBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = "";
  // em pedaços: String.fromCharCode com a foto inteira estoura a pilha
  for (let i = 0; i < view.length; i += 0x8000) binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Os modelos respondem em formatos diferentes; isto tira o conteúdo de qualquer um deles. */
function replyContent(out: unknown): unknown {
  if (!out || typeof out !== "object") return out;
  const o = out as Record<string, unknown>;
  if (o.response !== undefined) return o.response;
  const choice = Array.isArray(o.choices) ? (o.choices[0] as { message?: { content?: unknown } } | undefined) : undefined;
  const content = choice?.message?.content;
  if (Array.isArray(content)) return content.map((p) => (p && typeof p === "object" && "text" in p ? String((p as { text: unknown }).text) : "")).join("");
  return content ?? null;
}

/**
 * Lê um recibo com um modelo de visão e devolve uma sugestão já conferida.
 * A foto vai só para o Workers AI, na mesma conta Cloudflare; não é guardada aqui.
 */
export async function readReceipt(env: Env, bytes: ArrayBuffer, mime: string, currency: string): Promise<ReceiptSuggestion> {
  const extras = env as unknown as Extras;

  // Só nos testes: resposta fixa no lugar do modelo, para a rota ser testada sem rede.
  if (extras.TEST_RECEIPT_REPLY !== undefined) return normalizeReceipt(extractJson(extras.TEST_RECEIPT_REPLY), currency);

  if (!extras.AI) fail("unavailable", "A leitura de recibo não está ligada nesta instalação.");

  const input = {
    messages: [
      { role: "system", content: RECEIPT_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: "Leia este recibo e devolva o JSON." },
          { type: "image_url", image_url: { url: `data:${mime};base64,${toBase64(bytes)}` } },
        ],
      },
    ],
    max_tokens: 2500,
    temperature: 0,
  };
  const model = extras.RECEIPT_MODEL || DEFAULT_MODEL;

  const inicio = Date.now();
  let out: unknown;
  try {
    out = await extras.AI.run(model, { ...input, response_format: { type: "json_schema", json_schema: RECEIPT_SCHEMA } });
  } catch (first) {
    // nem todo modelo aceita resposta estruturada: tenta de novo pedindo o JSON só pelo texto
    try {
      out = await extras.AI.run(model, input);
    } catch (second) {
      console.error("leitura de recibo falhou", first, second);
      fail("unavailable", "Não deu para ler o recibo agora. Preencha os dados à mão e tente a leitura mais tarde.");
    }
  }

  const content = replyContent(out);
  const suggestion = normalizeReceipt(typeof content === "string" ? extractJson(content) : content, currency);
  // Fica no log do servidor para dar para entender uma leitura lenta ou que voltou vazia.
  console.log(
    `leitura de recibo: ${Date.now() - inicio} ms, foto de ${Math.round(bytes.byteLength / 1024)} kB, ${suggestion.items.length} itens, total ${suggestion.totalMinor ?? "não lido"}`,
  );
  if (suggestion.items.length === 0 && suggestion.totalMinor === null) {
    console.warn("leitura de recibo voltou vazia; resposta do modelo:", JSON.stringify(out)?.slice(0, 600));
  }
  return suggestion;
}
