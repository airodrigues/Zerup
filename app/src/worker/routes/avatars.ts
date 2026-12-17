import { and, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { drawingIndex, MAX_PHOTO_BYTES, PHOTO_SIZE } from "../../shared/avatars";
import { requireUser } from "../auth/middleware";
import { friendships, groupMembers, users } from "../db/schema";
import { canAdminGroups, fail, readBody, type AppEnv, type Ctx } from "../lib/http";
import { newId, now } from "../lib/ids";

export const avatarRoutes = new Hono<AppEnv>();
avatarRoutes.use(requireUser);

function visible(c: Ctx) {
  const db = c.var.db;
  const me = c.var.user.id;
  const mine = db.select({ id: groupMembers.groupId }).from(groupMembers).where(eq(groupMembers.userId, me));
  const together = db.select({ id: groupMembers.userId }).from(groupMembers)
    .where(canAdminGroups(c) ? undefined : inArray(groupMembers.groupId, mine));
  const friendsA = db.select({ id: friendships.userA }).from(friendships).where(eq(friendships.userB, me));
  const friendsB = db.select({ id: friendships.userB }).from(friendships).where(eq(friendships.userA, me));
  return or(eq(users.id, me), inArray(users.id, friendsA), inArray(users.id, friendsB), inArray(users.id, together));
}

avatarRoutes.get("/", async c => {
  const rows = await c.var.db.select({ id: users.id, key: users.avatarKey }).from(users)
    .where(and(isNotNull(users.avatarKey), visible(c)));
  return c.json(Object.fromEntries(rows.map(({id, key}) => [id, key])));
});

function storage(c: Ctx) {
  if (!c.env.RECEIPTS) fail("unavailable", "Não foi possível acessar as fotos agora.");
  return c.env.RECEIPTS;
}

const photoPath = (id: string, key: string) => "avatars/" + id + "/" + key + ".jpg";

avatarRoutes.get("/:id/:key", async c => {
  const { id, key } = c.req.param();
  const missing = "Foto indisponível.";
  if (!key.startsWith("foto-")) fail("not_found", missing);
  const [user] = await c.var.db.select({ id: users.id }).from(users)
    .where(and(eq(users.id, id), eq(users.avatarKey, key), visible(c)));
  if (!user) fail("not_found", missing);
  const file = await storage(c).get(photoPath(id, key));
  if (!file) fail("not_found", missing);
  return new Response(file.body, { headers: {
    "content-type": "image/jpeg", "x-content-type-options": "nosniff", "cross-origin-resource-policy": "same-origin",
  } });
});

// O recorte do app é JPEG quadrado. Rejeita outros formatos e dimensões antes de gravar.
function validPhoto(bytes: Uint8Array): boolean {
  if (bytes[0] !== 255 || bytes[1] !== 216 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let sized = false;
  for (let pos = 2; pos + 4 <= bytes.length;) {
    if (bytes[pos] !== 255) return false;
    const marker = bytes[pos + 1];
    const length = view.getUint16(pos + 2);
    if (length < 2 || pos + 2 + length > bytes.length) return false;
    if (marker === 0xc0 || marker === 0xc2) {
      if (length < 11 || view.getUint16(pos + 5) !== PHOTO_SIZE || view.getUint16(pos + 7) !== PHOTO_SIZE) return false;
      sized = true;
    }
    if (marker === 0xda) return sized && pos + 2 + length < bytes.length - 2;
    pos += length + 2;
  }
  return false;
}

async function discard(c: Ctx, key: string | null) {
  if (key?.startsWith("foto-")) {
    await storage(c).delete(photoPath(c.var.user.id, key)).catch(() => console.error("Falha ao limpar foto anterior"));
  }
}

avatarRoutes.put("/", bodyLimit({
  maxSize: MAX_PHOTO_BYTES,
  onError: () => fail("invalid", "Foto muito grande."),
}), async c => {
  const me = c.var.user;
  const mime = c.req.header("content-type")?.split(";")[0]?.toLowerCase();
  let key: string | null;
  if (mime === "image/jpeg") {
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.length > MAX_PHOTO_BYTES || !validPhoto(bytes)) fail("invalid", "Escolha uma foto válida.");
    key = "foto-" + newId();
    await storage(c).put(photoPath(me.id, key), bytes, { httpMetadata: { contentType: "image/jpeg" } });
  } else {
    const body = await readBody(c, z.object({ key: z.string().max(32).nullable() }).strict());
    if (body.key !== null && drawingIndex(body.key) < 0) fail("invalid", "Escolha um desenho da galeria.");
    key = body.key;
  }
  // Cada upload tem uma chave única. Uma troca concorrente nunca apaga a foto vencedora.
  const [updated] = await c.var.db.update(users).set({ avatarKey: key, updatedAt: now() })
    .where(and(eq(users.id, me.id), me.avatarKey === null ? isNull(users.avatarKey) : eq(users.avatarKey, me.avatarKey)))
    .returning({ id: users.id });
  if (!updated) {
    await discard(c, key);
    fail("conflict", "Seu avatar mudou em outro aparelho. Tente de novo.");
  }
  await discard(c, me.avatarKey);
  return c.json({ key });
});
