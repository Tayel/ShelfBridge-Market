/**
 * The table copy of the marketplace (server/mirror.ts), without a database: how a document becomes rows, and how
 * two versions are compared. The real-database checks are in db.test.ts (one file, so they never run in parallel).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTIONS, MIRROR_TABLES, SETTINGS_TABLE, canon, diff, project } from "../server/mirror";
import { emptyState } from "@/lib/seed";
import { today } from "@/lib/util";
import { world } from "./helpers";

test("canon ignores key order and drops undefined like JSON does", () => {
  assert.equal(canon({ b: 1, a: { d: [1, undefined], c: "x" }, z: undefined }), canon({ a: { c: "x", d: [1, null] }, b: 1 }));
  assert.equal(canon({ a: NaN }), '{"a":null}');
  assert.notEqual(canon({ a: 1 }), canon({ a: "1" }));
});

test("every list in the marketplace document has a table", () => {
  const listKeys = Object.entries(emptyState()).filter(([, v]) => Array.isArray(v)).map(([k]) => k).filter((k) => k !== "saved");
  for (const k of listKeys) assert.ok(COLLECTIONS.some((c) => c.key === k), `no table for state.${k}`);
  assert.equal(new Set(MIRROR_TABLES).size, MIRROR_TABLES.length);
});

test("projection fills search columns and keeps each record exactly", () => {
  const w = world();
  const cid = w.act("requestContract", [{ shopId: w.shopId, slot: 0, start: today(), months: 6 }], w.maker) as string;
  const p = project(w.s as never);
  const c = p.get("mkt_contracts")!.get(cid)!;
  assert.equal(c.shop_id, w.shopId);
  assert.equal(c.holder_id, "h-u-maker");
  assert.equal(JSON.parse(c.doc).id, cid);
  assert.equal(canon(JSON.parse(c.doc)), canon(w.contract(cid)));
  assert.equal(p.get("mkt_shops")!.get(w.shopId)!.status, "approved");
  // Settings: everything that isn't a list of records.
  const settings = p.get(SETTINGS_TABLE)!;
  assert.ok(settings.has("seq") && settings.has("saved") && !settings.has("shops"));
  // Every record of every list is there once.
  for (const col of COLLECTIONS) assert.equal(p.get(col.table)!.size, new Set(((w.s as never)[col.key] as { id: string }[]).map((x) => x.id)).size, col.key);
});

test("projection tolerates old documents with lists missing and records without ids", () => {
  const p = project({ shops: [{ id: "a" }, { name: "no id" }, null], seq: 3 });
  assert.equal(p.get("mkt_shops")!.size, 1);
  assert.equal(p.get("mkt_orders")!.size, 0);
  assert.equal(p.get(SETTINGS_TABLE)!.get("seq")!.doc, "3");
});

test("diff finds exactly what changed", () => {
  const w = world();
  const before = project(structuredClone(w.s) as never);
  w.act("requestContract", [{ shopId: w.shopId, slot: 0, start: today(), months: 6 }], w.maker);
  w.s.shops[0].name = "Loja Alfama Nova";
  const removed = w.s.notifications.shift();
  const d = diff(before, project(w.s as never));
  const by = (t: string) => d.find((x) => x.table === t);
  assert.equal(by("mkt_contracts")!.inserts.length, 1);
  assert.deepEqual(by("mkt_shops")!.updates.map((r) => r.id), [w.shopId]);
  if (removed) assert.ok(by("mkt_notices")!.deletes.includes(removed.id));
  assert.equal(by("mkt_orders"), undefined, "untouched tables are left alone");
  assert.deepEqual(diff(project(w.s as never), project(structuredClone(w.s) as never)), [], "no change, no writes");
});
