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
  const { MIRROR_TABLES } = await import("../server/mirror");
  await db.q(`drop table if exists app_state, action_log, saved_shops, sessions, login_tokens, users, mkt_mirror, mkt_history, ${MIRROR_TABLES.join(", ")} cascade`);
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

test("database: table copy of the marketplace", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  assert.match(dbName, /test/);
  process.env.DATABASE_URL = url;
  const db = await import("../server/db");
  const status = () => db.readMirrorStatus();
  const historyOf = async (version: number) => (await db.q<{ entity: string; op: string; source: string }>("select entity, op, source from mkt_history where version = $1", [version])).rows;

  await t.test("the first change brings the copy in step, and the check agrees", async () => {
    await db.changeState((d) => { d.seq += 1; });
    const st = await status();
    assert.equal(st.mirrorVersion, st.documentVersion);
    assert.ok(st.counts.mkt_shops > 0 && st.counts.mkt_settings > 0);
    const r = await db.runMirrorCheck();
    assert.equal(r.ok, true, JSON.stringify(r.differences));
    assert.equal(r.caughtUp, false);
  });

  await t.test("each change writes only what changed, with history", async () => {
    const { state } = await db.changeState((d) => { d.shops[0].name = "Renamed for the test"; });
    const st = await status();
    const rows = await historyOf(st.documentVersion!);
    assert.deepEqual(rows.map((r) => `${r.entity}:${r.op}:${r.source}`).sort(), ["mkt_shops:update:change"]);
    const doc = (await db.q<{ doc: { name: string } }>("select doc from mkt_shops where id = $1", [state.shops[0].id])).rows[0].doc;
    assert.equal(doc.name, "Renamed for the test");
  });

  await t.test("concurrent changes keep the copy in step", async () => {
    await Promise.all(Array.from({ length: 10 }, (_, i) => db.changeState((d) => { d.seq += 1; d.shops[i % d.shops.length].floorNote = `n${i}`; })));
    assert.equal((await db.runMirrorCheck()).ok, true);
  });

  await t.test("a failing copy never blocks the marketplace change, and catches up", async () => {
    await db.q("alter table mkt_shops rename to mkt_shops_away");
    try {
      const { state } = await db.changeState((d) => { d.shops[0].name = "Saved despite the copy"; });
      assert.equal((await db.readState()).shops[0].name, "Saved despite the copy");
      assert.equal(state.shops[0].name, "Saved despite the copy");
    } finally {
      await db.q("alter table mkt_shops_away rename to mkt_shops");
    }
    let st = await status();
    assert.ok(st.error, "the failure is recorded");
    assert.equal(st.mirrorVersion, st.documentVersion! - 1, "the copy stays at the last good version");
    await db.changeState((d) => { d.seq += 1; });
    st = await status();
    assert.equal(st.error, null);
    assert.equal(st.mirrorVersion, st.documentVersion);
    assert.ok((await historyOf(st.documentVersion!)).some((r) => r.entity === "mkt_shops" && r.source === "catch-up"));
    assert.equal((await db.runMirrorCheck()).ok, true);
  });

  await t.test("MIRROR_WRITES=off skips the copy; the check catches it up", async () => {
    process.env.MIRROR_WRITES = "off";
    try { await db.changeState((d) => { d.shops[1].name = "While switched off"; }); } finally { delete process.env.MIRROR_WRITES; }
    const st = await status();
    assert.equal(st.mirrorVersion, st.documentVersion! - 1);
    const r = await db.runMirrorCheck();
    assert.equal(r.caughtUp, true); assert.equal(r.ok, true);
  });

  await t.test("the check reports a copy that drifted, and rebuild fixes it", async () => {
    const id = (await db.readState()).shops[0].id;
    await db.q("update mkt_shops set doc = '{\"tampered\": true}' where id = $1", [id]);
    await db.q("insert into mkt_orders (id, doc, version) values ('ghost', '{}', 0)");
    const r = await db.runMirrorCheck();
    assert.equal(r.ok, false);
    assert.deepEqual(r.differences.map((d) => `${d.table}:${d.id}:${d.problem}`).sort(), [`mkt_orders:ghost:extra`, `mkt_shops:${id}:different`]);
    assert.equal((await status()).checkOk, false);
    const fixed = await db.runMirrorCheck({ repair: true });
    assert.equal(fixed.ok, true);
    assert.equal((await status()).checkOk, true);
  });

  await t.test("history can only be added to, except for erasure", async () => {
    await assert.rejects(db.q("delete from mkt_history"), /can only be added to/);
    await assert.rejects(db.q("update mkt_history set doc = null"), /can only be added to/);
    await assert.rejects(db.q("truncate mkt_history"), /can only be added to/);
    // Blanking personal details for an erasure request: only with the session setting, and only doc/redacted_at.
    const pool = new (await import("pg")).default.Pool({ connectionString: url, max: 1 });
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("set local inraf.history_redaction = 'on'");
      await assert.rejects(c.query("update mkt_history set entity = 'x' where id = (select min(id) from mkt_history)"), /can only be added to/);
      await c.query("rollback");
      await c.query("begin");
      await c.query("set local inraf.history_redaction = 'on'");
      const r = await c.query("update mkt_history set doc = null, redacted_at = now() where id = (select min(id) from mkt_history)");
      assert.equal(r.rowCount, 1);
      await c.query("commit");
    } finally { c.release(); await pool.end(); }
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
