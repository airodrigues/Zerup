import { locale, en } from "../shared/locale";
import type { ApiErrorCode } from "../shared/schemas";
import { t } from "./strings";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | "network",
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** Chama a API do Zerup. Erros viram `ApiError` já com mensagem para mostrar à pessoa. */
export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; account?: string } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: {
        "accept-language": locale,
        ...(init.body === undefined || init.body instanceof Blob ? {} : { "content-type": "application/json" }),
        ...(init.account ? { "X-Zerup-Account": init.account } : {}),
      },
      body: init.body instanceof Blob ? init.body : JSON.stringify(init.body),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "network", t.app.semConexao);
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* resposta sem JSON */
  }
  if (!res.ok) {
    const { error, message, ...extra } = (data ?? {}) as { error?: ApiErrorCode; message?: string };
    throw new ApiError(
      res.status,
      error ?? "internal",
      en ? englishError(res.status, message) : (message ?? t.app.erroGeral),
      extra,
    );
  }
  return data as T;
}

export const mensagemDe = (err: unknown): string => (err instanceof ApiError ? err.message : t.app.erroGeral);

function englishError(status: number, message?: string) {
  const specific: Record<string, string> = {
    "Use um e-mail fictício terminado em .test, como ana@zerup.test.":
      "Use a test address ending in .test, such as ana@zerup.test.",
    "E-mail já cadastrado. Entre na sua conta.": "Email already registered. Sign in instead.",
    "E-mail de teste não cadastrado.": "Test email not registered.",
    "Código inválido ou vencido. Solicite outro código se precisar.":
      "Invalid or expired code. Request another if needed.",
    "Antes de excluir a conta, transfira a gestão dos grupos que têm outras pessoas com conta.":
      "Transfer ownership of groups that include other accounts before deleting yours.",
    "Resolva os saldos e pagamentos pendentes antes de excluir.":
      "Settle outstanding balances and payments before deleting.",
    "Escolha alguém sem conta que participe da divisão.": "Select a participant without an account.",
    "O PIN atual não confere.": "Incorrect current PIN.",
  };
  if (message && Object.hasOwn(specific, message)) return specific[message]!;

  return (
    (
      {
        400: "Check the fields and try again.",
        401: "Check your sign-in details.",
        403: "You don't have permission for this action.",
        404: "Not found.",
        409: "This action conflicts with existing data.",
        410: "This link has expired.",
        423: "Too many attempts. Please try again later.",
        503: "This feature is unavailable.",
      } as Record<number, string>
    )[status] ?? t.app.erroGeral
  );
}
