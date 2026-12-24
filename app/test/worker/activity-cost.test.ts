import { expect, it } from "vitest";
import { getDb } from "../../src/worker/db/client";
import { visibleActivity } from "../../src/worker/routes/collab";
import { activity } from "../../src/worker/db/schema";
import { env } from "cloudflare:workers";
import { addAndJoin, call, db, register } from "./helpers";

/** O D1 cobra por linha lida, e cada app aberto consulta as novidades a cada minuto. */
it("o custo das novidades não cresce com as despesas de outras pessoas", async () => {
  const ana = await register("Ana");
  const bia = await addAndJoin(ana.cookie, { name: "Bia", phone: "11987660001" });
  const res = await call("POST", "/api/expenses", { cookie: ana.cookie, body: {
    guid: crypto.randomUUID(), description: "Café", costMinor: 1000, currencyCode: "BRL", date: "2026-12-20",
    paid: { [ana.id]: 1000 }, split: { type: "equal", userIds: [ana.id, bia.id] },
  } });
  expect(res.status).toBe(200);
  const read = async () => {
    const q = getDb(env).select().from(activity).where(visibleActivity(getDb(env), bia.id)).toSQL();
    const out = await db().prepare(q.sql).bind(...q.params).all();
    expect(out.results).toHaveLength(1);
    return out.meta.rows_read;
  };
  const before = await read();
  await db().prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 3000)
    INSERT INTO expenses (id,guid,description,cost_minor,currency_code,date,category_id,split_type,created_by,created_at,updated_at)
    SELECT 'x'||i,'x'||i,'d',100,'BRL','2026-12-01','geral','equal',?,1,1 FROM n`).bind(ana.id).run();
  expect(await read()).toBe(before);
});

it("um acerto alheio continua fora das novidades", async () => {
  const ana = await register("Ana");
  const bia = await addAndJoin(ana.cookie, { name: "Bia", phone: "11987660002" });
  const caio = await addAndJoin(ana.cookie, { name: "Caio", phone: "11987660003" });
  const pay = await call("POST", "/api/payments", { cookie: ana.cookie, body: {
    guid: crypto.randomUUID(), fromUserId: bia.id, toUserId: ana.id, amountMinor: 500, currencyCode: "BRL", date: "2026-12-20",
  } });
  await db().prepare("INSERT INTO activity (id,user_id,actor_id,kind,expense_id,created_at) VALUES ('alheia',?,?,'payment_created',?,1)")
    .bind(caio.id, ana.id, pay.body.expense.id).run();
  const feed = async (cookie: string) => (await call("GET", "/api/activity", { cookie })).body;
  expect(await feed(caio.cookie)).toMatchObject({ items: [], unread: 0 });
  expect((await feed(bia.cookie)).items).toHaveLength(1);
});
