import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { normalizePhone } from "../../shared/phone";
import { setupSchema } from "../../shared/schemas";
import { hashPassword, itersFromEnv } from "../auth/password";
import { createSession } from "../auth/session";
import { users } from "../db/schema";
import { fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { newId, now, safeEqual } from "../lib/ids";
import { mailEnabled } from "../lib/mail";
import { toMe } from "../lib/people";

/** Instalação local. A primeira conta não recebe privilégios especiais. */
export const setupRoutes = new Hono<AppEnv>();

async function findAccount(c: Ctx) {
  const rows = await c.var.db.select().from(users).where(eq(users.registrationStatus, "confirmed")).limit(1);
  return rows[0] ?? null;
}

function checkToken(c: Ctx, token: string): void {
  const expected = c.env.SETUP_TOKEN;
  if (!expected || !safeEqual(token, expected)) fail("forbidden", "Código de instalação incorreto.");
}

setupRoutes.get("/status", async (c) => {
  // Com envio de e-mail, qualquer pessoa cria a própria conta e a instalação por código não faz falta.
  const byCode = __ZERUP_TEST__ || !mailEnabled(c.env);
  return c.json({ needsSetup: byCode && (await findAccount(c)) === null });
});

setupRoutes.post("/", async (c) => {
  const body = await readBody(c, setupSchema);
  checkToken(c, body.token);
  if (await findAccount(c)) fail("forbidden", "O Zerup já foi instalado.");
  const phone = normalizePhone(body.phone);
  if (!phone) fail("invalid", "Celular inválido.", { field: "phone" });

  const pw = await hashPassword(body.password, itersFromEnv(c.env));
  const t = now();
  const id = newId();
  await c.var.db.insert(users).values({
    id,
    phone,
    phoneLogin: true,
    name: body.name,
    passwordHash: pw.hash,
    passwordSalt: pw.salt,
    passwordIters: pw.iters,
    registrationStatus: "confirmed",
    accountId: id,
    createdAt: t,
    updatedAt: t,
  });
  await createSession(c, id);
  const created = (await c.var.db.select().from(users).where(eq(users.id, id)))[0]!;
  return c.json({ user: toMe(created) });
});
