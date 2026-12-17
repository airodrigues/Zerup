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
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: init.body === undefined || init.body instanceof Blob ? undefined : { "content-type": "application/json" },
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
    throw new ApiError(res.status, error ?? "internal", message ?? t.app.erroGeral, extra);
  }
  return data as T;
}

export const mensagemDe = (err: unknown): string => (err instanceof ApiError ? err.message : t.app.erroGeral);
