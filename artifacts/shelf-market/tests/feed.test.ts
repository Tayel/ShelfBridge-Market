/** The FinCrime OS reads this feed and only accepts schema v1–v3, so its shape must only ever grow. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildComplianceFeed } from "@/lib/feed";
import { today } from "@/lib/util";
import { world } from "./helpers";

test("compliance feed stays v3 and keeps every top-level section", () => {
  const w = world();
  const cid = w.act("requestContract", [{ shopId: w.shopId, slot: 0, start: today(), months: 6 }], w.maker)!;
  w.agree(cid, w.maker);
  const feed = buildComplianceFeed(w.s, { live: true }) as unknown as Record<string, unknown>;
  assert.match(String(feed.schema), /\/v3$/);
  // Fields may be added, never removed or renamed (the reader would break).
  const TOP = ["schema", "source", "generatedAt", "currency", "shops", "applications", "makers", "contracts", "listings", "sales", "payments", "serviceFees", "settlements"];
  const CONTRACT = ["id", "ref", "shopId", "makerId", "status", "monthlyRent", "start", "end", "model", "commissionPct", "offers", "serviceFeeMonthly", "serviceFeeWaived"];
  for (const key of TOP) assert.ok(key in feed, `feed has ${key}`);
  const c = (feed.contracts as Record<string, unknown>[])[0];
  for (const key of CONTRACT) assert.ok(key in c, `contract has ${key}`);
});
