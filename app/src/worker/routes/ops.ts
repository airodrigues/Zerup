import { Hono } from "hono";
import { count, gt, isNotNull, isNull, like } from "drizzle-orm";
import { counters, groups, sessions, users, expenses } from "../db/schema";
import { fail, type AppEnv } from "../lib/http";
import { now, safeEqual } from "../lib/ids";
import { limits, month } from "../lib/usage";

export const ops = new Hono<AppEnv>();
ops.get("/", async (c) => {
  if (!__ZERUP_TEST__) {
    const token = c.env.OPS_TOKEN;
    if (!token || token.length < 32 || !safeEqual(c.req.header("authorization") ?? "", "Bearer " + token))
      fail("forbidden", "Acesso técnico restrito.");
  }
  const db = c.var.db;
  const [accounts, active, teams, records, usage] = await db.batch([
    db.select({ n: count() }).from(users).where(isNotNull(users.accountId)),
    db.select({ n: count() }).from(sessions).where(gt(sessions.expiresAt, now())),
    db.select({ n: count() }).from(groups).where(isNull(groups.deletedAt)),
    db.select({ n: count() }).from(expenses).where(isNull(expenses.deletedAt)),
    db
      .select()
      .from(counters)
      .where(like(counters.key, month() + ":%")),
  ]);
  return c.json({
    month: month(),
    accounts: accounts[0]!.n,
    sessions: active[0]!.n,
    groups: teams[0]!.n,
    expenses: records[0]!.n,
    demo: __ZERUP_TEST__,
    limits: limits(c.env),
    usage: Object.fromEntries(usage.map((v) => [v.key.split(":")[1], v.count])),
  });
});
