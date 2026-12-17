import { createMiddleware } from "hono/factory";
import { fail, type AppEnv } from "../lib/http";
import { readSession } from "./session";

/** Exige sessão válida e deixa a pessoa logada em `c.var.user`. */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const session = await readSession(c);
  if (!session) fail("unauthorized", "Entre na sua conta para continuar.");
  c.set("user", session.user);
  c.set("sessionId", session.sessionId);
  await next();
});

/**
 * Escritas só valem vindas da própria origem do app. O cookie já é SameSite=Lax;
 * isto fecha o caso de um formulário de outro site apontando para a API.
 */
export const sameOriginWrites = createMiddleware<AppEnv>(async (c, next) => {
  const method = c.req.method;
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const origin = c.req.header("origin");
    if (origin && origin !== new URL(c.req.url).origin) fail("forbidden", "Origem não permitida.");
  }
  await next();
});
