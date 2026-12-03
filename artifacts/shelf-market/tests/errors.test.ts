/**
 * Error alerts (server/errors.ts): personal data is scrubbed, errors group by kind, and the team gets one email per
 * kind (again only after "Mark fixed" or 6 hours). The database part runs only with TEST_DATABASE_URL.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPath, fingerprint, scrub } from "../server/errors";

test("scrub removes emails, tokens and connection strings", () => {
  const out = scrub("User ana.maker+1@example.co.uk failed with token abcdefghijklmnopqrstuvwxyz0123456789ABCD at postgres://u:p@host/db");
  assert.ok(!out.includes("ana.maker"), out);
  assert.ok(out.includes("[email]"));
  assert.ok(out.includes("[token]"));
  assert.ok(!out.includes("u:p@host"), out);
  assert.equal(scrub("x".repeat(5000)).length <= 2000, true);
});

test("cleanPath keeps only the path", () => {
  assert.equal(cleanPath("/api/auth/verify?token=secret123"), "/api/auth/verify");
  assert.equal(cleanPath("https://inraf.com/signin?email=a@b.com#x"), "/signin");
  assert.equal(cleanPath("/makers/h-u-42"), "/makers/h-u-42");
});

test("fingerprint groups the same error with different numbers and queries", () => {
  const a = fingerprint("server", "Order 123 not found", "Error\n    at load (/app/x.js:10:5)");
  const b = fingerprint("server", "Order 456 not found", "Error\n    at load (/app/x.js:11:7)");
  const c = fingerprint("browser", "Order 123 not found", "Error\n    at load (/app/x.js:10:5)");
  const d = fingerprint("server", "Something else", "Error\n    at load (/app/x.js:10:5)");
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
});

const url = process.env.TEST_DATABASE_URL ?? "";
const dbName = url ? new URL(url).pathname.slice(1) : "";

test("database: errors are recorded, grouped and alerted once", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  assert.match(dbName, /test/, `refusing to run against database "${dbName}" (name must contain "test")`);
  // Own database: the other database tests drop and recreate tables at the same time.
  const own = new URL(url); own.pathname = `/${dbName}_errors`;
  const pg = (await import("pg")).default;
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(`create database "${dbName}_errors"`).catch((e: { code?: string }) => { if (e.code !== "42P04") throw e; });
  await admin.end();
  process.env.DATABASE_URL = own.toString();
  process.env.RESEND_API_KEY = "test-key";
  process.env.ADMIN_EMAILS = "team@inraf.test";
  const emails: { subject: string; text: string; to: string[] }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: unknown, init?: { body?: string }) => {
    if (String(input).includes("resend.com")) { emails.push(JSON.parse(String(init?.body ?? "{}"))); return new Response("{}", { status: 200 }); }
    return realFetch(input as string, init as RequestInit);
  }) as typeof fetch;
  const db = await import("../server/db");
  const errors = await import("../server/errors");
  await db.q("drop table if exists app_errors");
  t.after(async () => { globalThis.fetch = realFetch; delete process.env.RESEND_API_KEY; await db.closePool(); });

  await t.test("a new error is stored scrubbed and emailed", async () => {
    const row = await errors.recordError({ source: "server", message: "Boom for ana@example.com", detail: "Error\n    at f (/srv/a.js:1:1)", path: "/api/state?x=1" });
    assert.ok(row);
    assert.equal(row.message, "Boom for [email]");
    assert.equal(row.path, "/api/state");
    assert.equal(emails.length, 1);
    assert.deepEqual(emails[0].to, ["team@inraf.test"]);
    assert.match(emails[0].subject, /New error/);
    assert.ok(!emails[0].text.includes("ana@example.com"));
  });

  await t.test("the same kind again is counted, not emailed", async () => {
    const row = await errors.recordError({ source: "server", message: "Boom for bob@example.com", detail: "Error\n    at f (/srv/a.js:2:9)" });
    assert.equal(row?.count, 2);
    assert.equal(emails.length, 1);
    const rows = await errors.listErrors();
    assert.equal(rows.length, 1);
  });

  await t.test("marked fixed, then back: emailed again", async () => {
    const [r] = await errors.listErrors();
    await errors.setResolved(r.id, "team@inraf.test", true);
    assert.ok((await errors.listErrors())[0].resolved_at);
    const again = await errors.recordError({ source: "server", message: "Boom for carol@example.com", detail: "Error\n    at f (/srv/a.js:3:3)" });
    assert.equal(again?.resolved_at, null);
    assert.equal(emails.length, 2);
    assert.match(emails[1].subject, /back/);
  });

  await t.test("browser reports keep only plain strings", async () => {
    await errors.recordBrowserError({ message: "TypeError: x is undefined", stack: "at y (app.js:1:1)", path: "/explore?q=secret" });
    await errors.recordBrowserError({ message: 42, stack: {} } as unknown as Record<string, unknown>);
    const rows = (await errors.listErrors()).filter((r) => r.source === "browser");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].path, "/explore");
  });

  await t.test("never throws, even when the database is unreachable", async () => {
    await db.closePool();
    process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/nothing_test";
    const r = await errors.recordError({ source: "server", message: "x" });
    assert.equal(r, null);
    process.env.DATABASE_URL = own.toString();
    await db.closePool();
  });

  await t.test("old errors are purged", async () => {
    await db.q("update app_errors set last_at = now() - interval '200 days' where source = 'browser'");
    const n = await errors.purgeOldErrors();
    assert.equal(n, 1);
  });
});
