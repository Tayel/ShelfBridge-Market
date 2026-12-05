/** Sample stores and makers are shown on the site as examples only: they must never reach the real data (feed main lists, admin figures, intelligence). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { seedState } from "@/lib/seed";
import { realState, sampleState, sampleIds, sampleCounts } from "@/lib/samples";
import { buildComplianceFeed, ILLUSTRATION_NOTE, type ComplianceFeed } from "@/lib/feed";
import { today } from "@/lib/util";
import { person, world } from "./helpers";
import { viewFor } from "../server/view";

test("realState holds no sample store, maker or anything linked to them", () => {
  const s = seedState();
  const ids = sampleIds(s);
  assert.ok(ids.shops.size > 0 && ids.makers.size > 0, "seed has samples");
  const r = realState(s);
  assert.equal(r.shops.filter((x) => ids.shops.has(x.id)).length, 0);
  assert.equal(r.holders.filter((x) => ids.makers.has(x.id)).length, 0);
  for (const c of r.contracts) assert.ok(!ids.shops.has(c.shopId) && !ids.makers.has(c.holderId));
  for (const l of r.listings) assert.ok(!ids.shops.has(l.shopId) && !ids.makers.has(l.holderId));
  for (const o of r.orders) assert.ok(!ids.shops.has(o.shopId) && !ids.makers.has(o.holderId));
  assert.equal(r.invoices.length, 0);
});

test("sampleState keeps every sample record", () => {
  const s = seedState();
  const x = sampleState(s);
  assert.equal(x.shops.length, s.shops.length);
  assert.equal(x.contracts.length, s.contracts.length);
  assert.equal(x.orders.length, s.orders.length);
  assert.deepEqual(sampleCounts(s), { shops: s.shops.length, makers: s.holders.length, contracts: s.contracts.length, sales: s.orders.length });
});

test("live feed: real records in the main lists, samples under illustration", () => {
  const w = world();
  const cid = w.act("requestContract", [{ shopId: w.shopId, slot: 0, start: today(), months: 6 }], w.maker)!;
  w.agree(cid, w.maker);
  const seeded = seedState();
  const s = { ...w.s, shops: [...w.s.shops, ...seeded.shops], holders: [...w.s.holders, ...seeded.holders], contracts: [...w.s.contracts, ...seeded.contracts] };
  const feed = buildComplianceFeed(s, { live: true }) as ComplianceFeed;
  assert.deepEqual(feed.shops.map((x) => x.id), w.s.shops.map((x) => x.id));
  assert.ok(feed.shops.every((x) => !x.seeded));
  assert.equal(feed.contracts.length, w.s.contracts.length);
  assert.equal(feed.illustration!.note, ILLUSTRATION_NOTE);
  assert.equal(feed.illustration!.shops.length, seeded.shops.length);
  assert.equal(feed.illustration!.contracts.length, seeded.contracts.length);
});

test("browser demo feed keeps everything in the main lists", () => {
  const s = seedState();
  const feed = buildComplianceFeed(s) as Record<string, unknown>;
  assert.equal((feed.shops as unknown[]).length, s.shops.filter((x) => x.status !== "pending" || x.seeded).length);
  assert.ok(!("illustration" in feed));
});

test("live site: only the InRaf team receives sample stores and makers", () => {
  const s = seedState();
  const ids = sampleIds(s);
  const admin = person("admin", true), user = person("user");
  for (const v of [viewFor(s, null, "v:visitor", []), viewFor(s, user.me, user.principal, [])]) {
    assert.equal(v.shops.filter((x) => ids.shops.has(x.id)).length, 0);
    assert.equal(v.holders.filter((x) => ids.makers.has(x.id)).length, 0);
    assert.equal(v.listings.length, 0);
    assert.equal(v.contracts.length, 0);
  }
  const a = viewFor(s, admin.me, admin.principal, []);
  assert.equal(a.shops.length, s.shops.length);
  assert.equal(a.holders.length, s.holders.length);
});
