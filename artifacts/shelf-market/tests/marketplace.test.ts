/** Stage 2 marketplace modules: switches, maker profiles, shop pins, monthly sales reports, and who sees what. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { viewFor } from "../server/view";
import { draftSalesReport, monthOf, reportTotals, shopsForMaker } from "@/lib/marketplace";
import { nowIso, today } from "@/lib/util";
import type { Listing, Order, State } from "@/lib/types";
import { throwsLike, visitor, world } from "./helpers";

const on = (s: State, ...keys: string[]) => { for (const k of keys) (s.features ??= {})[k as "map"] = { on: true, updatedAt: nowIso(), updatedBy: "test" }; };
const PROFILE = { brand: "Cortiça Viva", tagline: "Cork from the Alentejo", story: "We make cork bags and wallets by hand in a small workshop near Évora.", kinds: ["cork", "accessories"], city: "Lisbon", country: "pt" };

/** A signed rental with one product on the shelf, and one recorded till sale this month. */
function rented() {
  const w = world();
  const cid = w.act("requestContract", [{ shopId: w.shopId, slot: 0, start: today(), months: 6 }], w.maker)!;
  w.agree(cid, w.maker);
  const c = w.contract(cid);
  const l: Listing = { id: "lst-1", tokenId: c.tokenId, shopId: w.shopId, holderId: c.holderId, name: "Cork wallet", sku: "CW-1", category: "craft", description: "", color: "#a0522d", origin: "PT", retail: 25, cost: 10, taxRate: 0, batch: "B1", initialQty: 20, available: 18, sold: 2, returned: 0, status: "active", createdAt: nowIso(), updatedAt: nowIso() };
  w.s.listings.push(l);
  const o = { id: "ord-1", ref: "ORD-1", listingId: l.id, tokenId: c.tokenId, shopId: w.shopId, holderId: c.holderId, contractId: cid, productName: l.name, sku: l.sku, qty: 2, unit: 25, subtotal: 50, tax: 0, taxRate: 0, serviceFee: 0, commission: 0, gross: 50, net: 50, payment: "captured", payout: "none", simRef: "", customerLabel: "", createdAt: nowIso(), capturedAt: nowIso(), stockDeducted: true, channel: "till" } as Order;
  w.s.orders.push(o);
  return { ...w, cid, tokenId: c.tokenId, month: monthOf(nowIso()) };
}

test("Stage 2 modules are refused while switched off, except for the InRaf team", () => {
  const w = rented();
  throwsLike(() => w.act("setMakerProfile", [PROFILE, false], w.maker), /isn't available yet/);
  throwsLike(() => w.act("setShopPin", [w.shopId, 38.71, -9.13], w.owner), /isn't available yet/);
  throwsLike(() => w.act("submitSalesReport", [w.tokenId, w.month, [], ""], w.owner), /isn't available yet/);
  // The team can check modules on the live site before switching them on.
  w.act("setMakerProfile", [PROFILE, false], w.admin);
  w.act("setShopPin", [w.shopId, 38.71, -9.13], w.admin);
  on(w.s, "makerProfiles", "map");
  w.act("setMakerProfile", [PROFILE, false], w.maker);
});

test("maker profiles: validation, consent to publish, and who sees them", () => {
  const w = rented();
  on(w.s, "makerProfiles");
  throwsLike(() => w.act("setMakerProfile", [{ ...PROFILE, brand: "" }, false], w.maker), /brand name/);
  throwsLike(() => w.act("setMakerProfile", [{ ...PROFILE, website: "http://x.pt" }, false], w.maker), /https/);
  throwsLike(() => w.act("setMakerProfile", [{ ...PROFILE, story: "short" }, true, true], w.maker), /at least 40/);
  throwsLike(() => w.act("setMakerProfile", [{ ...PROFILE, kinds: ["nonsense"] }, true, true], w.maker), /at least one/);
  throwsLike(() => w.act("setMakerProfile", [PROFILE, true, false], w.maker), /public/);
  w.act("setMakerProfile", [PROFILE, false], w.maker);
  const holder = (st: State) => st.holders.find((h) => h.id === "h-u-maker")!;
  assert.equal(holder(w.s).profile?.published, false);
  assert.equal(holder(w.s).profile?.country, "PT");
  // A draft is private.
  assert.equal(holder(viewFor(w.s, w.stranger.me, "u:stranger", [])).profile, undefined);
  assert.ok(holder(viewFor(w.s, w.maker.me, "u:maker", [])).profile, "the maker sees their own draft");
  w.act("setMakerProfile", [PROFILE, true, true], w.maker);
  assert.equal(holder(viewFor(w.s, null, "v:x", [])).profile?.brand, "Cortiça Viva");
  // Switching the module off hides every profile from others again, without deleting it.
  w.s.features!.makerProfiles!.on = false;
  assert.equal(holder(viewFor(w.s, null, "v:x", [])).profile, undefined);
  assert.ok(holder(w.s).profile?.published);
  // A frozen maker's profile stops showing to others.
  w.s.features!.makerProfiles!.on = true;
  assert.equal(holder(viewFor(w.s, null, "v:x", [], new Set(["maker"]))).profile, undefined);
  // Shops that take what they make: the Lisbon craft shop matches cork.
  assert.deepEqual(shopsForMaker(w.s, holder(w.s)).map((x) => x.id), [w.shopId]);
  // Re-saving a published profile doesn't ask for consent again.
  w.act("setMakerProfile", [{ ...PROFILE, tagline: "New line" }, true, false], w.maker);
});

test("shop pins: only the shop's owner, valid places only, removable", () => {
  const w = rented();
  on(w.s, "map");
  throwsLike(() => w.act("setShopPin", [w.shopId, 38.7, -9.1], w.maker), /can't do that/);
  throwsLike(() => w.act("setShopPin", [w.shopId, 95, -9.1], w.owner), /isn't a place/);
  w.act("setShopPin", [w.shopId, 38.7123456, -9.1309999], w.owner);
  assert.deepEqual(w.s.shops.find((x) => x.id === w.shopId)!.listing.geo, [38.71235, -9.131]);
  w.act("setShopPin", [w.shopId, null, null], w.owner);
  assert.equal(w.s.shops.find((x) => x.id === w.shopId)!.listing.geo, undefined);
});

test("sales reports: the shop reports, the maker confirms or disputes, the shop corrects", () => {
  const w = rented();
  on(w.s, "salesReporting");
  const draft = draftSalesReport(w.s, w.tokenId, w.month);
  assert.deepEqual(draft.map((d) => [d.listingId, d.recordedUnits, d.recordedRevenue]), [["lst-1", 2, 50]]);
  throwsLike(() => w.act("submitSalesReport", [w.tokenId, w.month, [], ""], w.maker), /Only the shop/);
  throwsLike(() => w.act("submitSalesReport", [w.tokenId, "2999-01", [], ""], w.owner), /hasn't started/);
  throwsLike(() => w.act("submitSalesReport", [w.tokenId, w.month, [{ listingId: "lst-1", units: 1, revenue: 25 }], ""], w.owner), /can't be lower/);
  throwsLike(() => w.act("submitSalesReport", [w.tokenId, w.month, [{ listingId: "lst-1", units: 5, revenue: 0 }], ""], w.owner), /what those 5 sold for/);
  const id = w.act("submitSalesReport", [w.tokenId, w.month, [{ listingId: "lst-1", units: 5, revenue: 125 }], "3 sold before we used InRaf's till"], w.owner)!;
  const r = () => w.s.salesReports.find((x) => x.id === id)!;
  assert.deepEqual(reportTotals(r()), { units: 5, revenue: 125, extraUnits: 3 });
  throwsLike(() => w.act("submitSalesReport", [w.tokenId, w.month, [], ""], w.owner), /already reported/);
  assert.ok(w.s.notifications.some((n) => n.title === "Monthly sales report to check" && n.userIds?.includes("u:maker")), "the maker is told");
  // Only the maker on that shelf decides; a dispute needs a reason.
  throwsLike(() => w.act("decideSalesReport", [id, true, ""], w.owner), /Only the maker/);
  throwsLike(() => w.act("decideSalesReport", [id, false, ""], w.maker), /what looks wrong/);
  w.act("decideSalesReport", [id, false, "We delivered 4, not 5"], w.maker);
  assert.equal(r().status, "disputed");
  assert.ok(w.s.notifications.some((n) => n.title === "Sales report disputed" && n.userIds?.includes("u:owner")));
  // The shop sends a corrected report, which the maker confirms.
  const id2 = w.act("submitSalesReport", [w.tokenId, w.month, [{ listingId: "lst-1", units: 4, revenue: 100 }], ""], w.owner)!;
  assert.equal(w.s.salesReports.find((x) => x.id === id2)!.replaces, id);
  w.act("decideSalesReport", [id2, true, ""], w.maker);
  throwsLike(() => w.act("decideSalesReport", [id2, true, ""], w.maker), /already confirmed/);
  throwsLike(() => w.act("submitSalesReport", [w.tokenId, w.month, [], ""], w.owner), /already confirmed/);
  // Only the shop, the maker and the team see reports.
  assert.equal(viewFor(w.s, w.stranger.me, "u:stranger", []).salesReports.length, 0);
  assert.equal(viewFor(w.s, visitor.me, "v:visitor", []).salesReports.length, 0);
  assert.equal(viewFor(w.s, w.maker.me, "u:maker", []).salesReports.length, 2);
  assert.equal(viewFor(w.s, w.owner.me, "u:owner", []).salesReports.length, 2);
});

test("sales reports need a signed rental", () => {
  const w = world();
  on(w.s, "salesReporting");
  const cid = w.act("requestContract", [{ shopId: w.shopId, slot: 0, start: today(), months: 6 }], w.maker)!;
  throwsLike(() => w.act("submitSalesReport", [w.contract(cid).tokenId, monthOf(nowIso()), [], ""], w.owner), /once the rental agreement is signed/);
});
