import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ZodType } from "zod";
import type { ApiErrorCode } from "../../shared/schemas";
import type { Db } from "../db/client";
import type { UserRow } from "../db/schema";

export type AppEnv = {
  Bindings: Env;
  Variables: { db: Db; user: UserRow; sessionId: string };
};

export type Ctx = Context<AppEnv>;

/** Acesso temporário a grupos sem adicionar o administrador à divisão. */
export function canAdminGroups(c: Ctx) {
  const access: string | undefined = c.env.ADMIN_GROUP_ACCESS;
  return c.var.user.isOwner && access === "enabled";
}

const STATUS: Record<ApiErrorCode, ContentfulStatusCode> = {
  invalid: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  gone: 410,
  locked: 423,
  unavailable: 503,
  internal: 500,
};

/** Erro esperado: vira resposta JSON `{ error, message }` com o status do código. */
export class HttpError extends Error {
  readonly status: ContentfulStatusCode;
  constructor(
    readonly code: ApiErrorCode,
    message?: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.status = STATUS[code];
  }
}

export function fail(code: ApiErrorCode, message?: string, extra?: Record<string, unknown>): never {
  throw new HttpError(code, message, extra);
}

/** Lê e valida o corpo JSON; qualquer problema vira 400. */
export async function readBody<T>(c: Ctx, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    fail("invalid", "Corpo da requisição inválido.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    fail("invalid", "Dados inválidos.", { field: first?.path.join(".") });
  }
  return parsed.data;
}
