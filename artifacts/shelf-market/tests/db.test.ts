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
  await db.q(`drop table if exists request_pictures, app_state, action_log, saved_shops, sessions, login_tokens, users, mkt_mirror, mkt_history, msg_reads, msg_messages, msg_threads, ${MIRROR_TABLES.join(", ")} cascade`);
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

test("database: messages between makers and shops", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  assert.match(dbName, /test/);
  process.env.DATABASE_URL = url;
  const db = await import("../server/db");
  const msg = await import("../server/messages");
  const who = (id: string, isAdmin = false) => ({ id, email: `${id}@inraf.test`, name: id, isAdmin, holderId: `h-u-${id}` });
  const owner = who("m-owner"), maker = who("m-maker"), other = who("m-other"), admin = who("m-admin", true);
  for (const u of [owner, maker, other, admin]) await db.q("insert into users (id, email, name) values ($1, $2, $3) on conflict do nothing", [u.id, u.email, u.name]);
  await db.changeState((d) => {
    const base = d.shops[0];
    d.shops.push({ ...structuredClone(base), id: "shop-msg", name: "Loja das Mensagens", seeded: false, status: "approved", ownerUserId: owner.id });
    if (d.features?.messaging) d.features.messaging.on = false;
  });
  const state = () => db.readState();
  const none = new Set<string>();
  const status = (e: unknown) => (e as { status?: number }).status;
  let thread = "";

  await t.test("refused while switched off, except for the InRaf team", async () => {
    await assert.rejects(msg.sendMessage(await state(), maker, { shopId: "shop-msg", body: "Olá", consent: true }, none), /isn't available yet/);
    await assert.rejects(msg.listThreads(await state(), null), /Sign in/);
    await db.changeState((d) => { (d.features ??= {}).messaging = { on: true, updatedAt: new Date().toISOString(), updatedBy: "test" }; });
  });

  await t.test("first message needs consent, then starts one conversation per maker and shop", async () => {
    await assert.rejects(msg.sendMessage(await state(), maker, { shopId: "shop-msg", body: "Olá" }, none), (e) => (e as { code?: string }).code === "consent");
    const r = await msg.sendMessage(await state(), maker, { shopId: "shop-msg", body: "Olá, I make cork wallets. Is the shelf by the till free?", consent: true }, none);
    assert.equal(r.ok, true); thread = (r as { threadId: string }).threadId;
    const again = await msg.sendMessage(await state(), maker, { shopId: "shop-msg", body: "And how often do you restock?" }, none);
    assert.equal((again as { threadId: string }).threadId, thread, "same conversation");
    // One notice for the batch: the owner hasn't read the first message yet.
    const notes = (await state()).notifications.filter((n) => n.userIds?.includes(`u:${owner.id}`) && n.title === "New message");
    assert.equal(notes.length, 1);
    assert.ok(!notes[0].body.includes("cork"), "the notice doesn't repeat the message text");
  });

  await t.test("only the two sides read it; the team can, and that's logged", async () => {
    const list = await msg.listThreads(await state(), owner);
    assert.equal(list.threads.length, 1); assert.equal(list.threads[0].unread, 2); assert.equal(list.threads[0].role, "shop");
    await assert.rejects(msg.getThread(await state(), other, thread), (e) => status(e) === 404);
    const seen = await msg.getThread(await state(), owner, thread);
    assert.equal(seen.messages.length, 2);
    assert.equal((await msg.listThreads(await state(), owner)).threads[0].unread, 0, "opening marks it read");
    const asTeam = await msg.getThread(await state(), admin, thread);
    assert.equal(asTeam.thread.reviewing, true);
    const logged = await db.q<{ n: string }>("select count(*) as n from action_log where actor = $1 and action = $2", [admin.email, `messages.open:${thread}`]);
    assert.equal(Number(logged.rows[0].n), 1);
  });

  await t.test("the shop replies; other accounts can't write in it or to their own shop", async () => {
    await msg.sendMessage(await state(), owner, { threadId: thread, body: "Yes, it's free from next month.", consent: true }, none);
    assert.ok((await state()).notifications.some((n) => n.userIds?.includes(`u:${maker.id}`) && n.link === `/messages/${thread}`));
    await assert.rejects(msg.sendMessage(await state(), other, { threadId: thread, body: "hi", consent: true }, none), (e) => status(e) === 404);
    await assert.rejects(msg.sendMessage(await state(), owner, { shopId: "shop-msg", body: "hi" }, none), /your own shop/);
    await assert.rejects(msg.sendMessage(await state(), maker, { threadId: thread, body: "x".repeat(2001) }, none), /under 2000/);
    await assert.rejects(msg.sendMessage(await state(), maker, { threadId: thread, body: "   " }, none), /Write a message/);
  });

  await t.test("frozen accounts get the neutral refusal", async () => {
    const r = await msg.sendMessage(await state(), maker, { threadId: thread, body: "hello" }, new Set([maker.id]));
    assert.equal(r.ok, false);
  });

  await t.test("reporting: only the recipient, once; the team marks it reviewed", async () => {
    const m = await msg.getThread(await state(), maker, thread);
    const fromMaker = m.messages.find((x) => x.from === "maker")!, fromShop = m.messages.find((x) => x.from === "shop")!;
    await assert.rejects(msg.reportMessage(await state(), maker, { messageId: fromMaker.id, reason: "mine" }), /not found/);
    await msg.reportMessage(await state(), owner, { messageId: fromMaker.id, reason: "Asked to pay outside InRaf" });
    await assert.rejects(msg.reportMessage(await state(), owner, { messageId: fromMaker.id, reason: "again" }), /already reported/);
    const reports = await msg.reportedMessages(await state());
    assert.equal(reports.length, 1); assert.equal(reports[0].from, "maker");
    await msg.markReviewed(admin, reports[0].id);
    assert.ok((await msg.reportedMessages(await state()))[0].reviewedAt);
    assert.ok(fromShop);
  });

  await t.test("rate limit: 30 messages an hour", async () => {
    await db.q("insert into msg_messages (thread_id, sender_user_id, body) select $1, $2, 'x' from generate_series(1, 30)", [thread, maker.id]);
    await assert.rejects(msg.sendMessage(await state(), maker, { threadId: thread, body: "one more" }, none), (e) => status(e) === 429);
  });

  await t.test("deleting an account deletes its conversations", async () => {
    await db.q("delete from users where id = $1", [maker.id]);
    const n = await db.q<{ n: string }>("select (select count(*) from msg_threads) + (select count(*) from msg_messages) as n");
    assert.equal(Number(n.rows[0].n), 0);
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

test("database: request pictures", { skip: !url && "TEST_DATABASE_URL not set" }, async () => {
  process.env.DATABASE_URL = url;
  const db = await import("../server/db");
  const { getPictures, savePictures } = await import("../server/pictures");
  const { world } = await import("./helpers");
  const { today } = await import("@/lib/util");
  const w = world();
  const cid = w.act("requestContract", [{ shopId: w.shopId, slot: 0, holderId: w.maker.me!.holderId, start: today() }], w.maker)!;
  for (const p of [w.maker, w.owner]) await db.q("insert into users (id, email, name) values ($1, $2, $3) on conflict do nothing", [p.me!.id, p.me!.email, p.me!.name]);
  const jpg = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
  const pics = (n: number) => ({ pictures: Array.from({ length: n }, (_, i) => ({ product: `P${i}`, url: jpg })) });
  await assert.rejects(savePictures(w.s, null, cid, pics(1)), /Sign in/);
  await assert.rejects(savePictures(w.s, w.stranger.me, cid, pics(1)), /not found/);
  await assert.rejects(savePictures(w.s, w.owner.me, cid, pics(1)), /not found/);
  await assert.rejects(savePictures(w.s, w.maker.me, cid, pics(7)), /up to 6/);
  await assert.rejects(savePictures(w.s, w.maker.me, cid, { pictures: [{ product: "x", url: "data:image/svg+xml;base64,AAAA" }] }), /JPEG/);
  await savePictures(w.s, w.maker.me, cid, pics(3));
  await savePictures(w.s, w.maker.me, cid, pics(2));
  for (const p of [w.maker, w.owner, w.admin]) assert.equal((await getPictures(w.s, p.me, cid)).pictures.length, 2, p.principal);
  for (const p of [w.stranger, w.maker2]) await assert.rejects(getPictures(w.s, p.me, cid), /not found/);
  await assert.rejects(getPictures(w.s, null, cid), /Sign in/);
  await db.q("delete from users where id = $1", [w.maker.me!.id]);
  assert.equal((await getPictures(w.s, w.admin.me, cid)).pictures.length, 0, "deleting the account deletes its pictures");
});
