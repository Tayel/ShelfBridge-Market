/**
 * The real database layer against a real Postgres. Skipped unless TEST_DATABASE_URL is set, and refuses any
 * database whose name doesn't contain "test", so it can never run against staging or production.
 *   TEST_DATABASE_URL=postgres://localhost:5499/inraf_test pnpm test db
 */
import { test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL ?? "";
const dbName = url ? new URL(url).pathname.slice(1) : "";

test("database: shared state under a row lock", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  assert.match(dbName, /test/, `refusing to run against database "${dbName}" (name must contain "test")`);
  process.env.DATABASE_URL = url;
  const db = await import("../server/db");
  await db.q("drop table if exists app_state, action_log, saved_shops, sessions, login_tokens, users cascade");
  // ready() creates tables once per process; reset it so the dropped tables are created again.
  await db.closePool();

  await t.test("first read seeds the marketplace", async () => {
    const s = await db.readState();
    assert.ok(s.shops.length > 0, "sample stores seeded");
    assert.ok(Array.isArray(s.serviceFees));
  });

  await t.test("concurrent changes never overwrite each other", async () => {
    const start = (await db.readState()).seq;
    await Promise.all(Array.from({ length: 15 }, () => db.changeState((d) => { d.seq += 1; })));
    assert.equal((await db.readState()).seq, start + 15);
  });

  await t.test("a failing change rolls back completely", async () => {
    const before = await db.readState();
    await assert.rejects(db.changeState((d) => { d.seq += 100; d.shops = []; throw new Error("boom"); }), /boom/);
    const after = await db.readState();
    assert.equal(after.seq, before.seq); assert.equal(after.shops.length, before.shops.length);
  });

  await t.test("action log records outcomes", async () => {
    await db.logAction("u:test", "requestContract", false, "nope");
    const r = await db.q<{ n: string }>("select count(*) as n from action_log where actor = 'u:test'");
    assert.equal(Number(r.rows[0].n), 1);
  });
});

test.after(async () => { if (url) { const db = await import("../server/db"); await db.closePool?.(); } });

test("database: staging and production stay apart", { skip: !url && "TEST_DATABASE_URL not set" }, async () => {
  assert.match(dbName, /test/);
  process.env.DATABASE_URL = url;
  const db = await import("../server/db");
  await db.closePool();
  await db.q("drop table if exists deployment_meta");
  // This database already holds the marketplace from the test above.
  await assert.rejects(db.checkDatabaseRole({ query: (t: string, v?: unknown[]) => db.q(t, v) } as never, "staging"), /already holds data/);
  await db.checkDatabaseRole({ query: (t: string, v?: unknown[]) => db.q(t, v) } as never, "production");
  await db.checkDatabaseRole({ query: (t: string, v?: unknown[]) => db.q(t, v) } as never, "production"); // again: fine
  await assert.rejects(db.checkDatabaseRole({ query: (t: string, v?: unknown[]) => db.q(t, v) } as never, "staging"), /connected to the production database/);
  await db.checkDatabaseRole({ query: (t: string, v?: unknown[]) => db.q(t, v) } as never, "local"); // local runs never refuse
  // An empty database becomes staging, and production then refuses it.
  await db.q("drop table if exists deployment_meta");
  await db.q("delete from app_state"); await db.q("delete from users");
  await db.checkDatabaseRole({ query: (t: string, v?: unknown[]) => db.q(t, v) } as never, "staging");
  await assert.rejects(db.checkDatabaseRole({ query: (t: string, v?: unknown[]) => db.q(t, v) } as never, "production"), /connected to the staging database/);
  assert.equal(db.deploymentKind({ VERCEL_ENV: "preview" }), "staging");
  assert.equal(db.deploymentKind({ VERCEL_ENV: "production" }), "production");
  assert.equal(db.deploymentKind({}), "local");
  await db.q("drop table if exists deployment_meta");
});
