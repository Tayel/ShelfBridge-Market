/** Server-side permissions: admin-only actions, unknown actions, size limits, and what each person can see. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyAction } from "../server/policy";
import { viewFor } from "../server/view";
import { today } from "@/lib/util";
import { throwsLike, visitor, world } from "./helpers";

const ADMIN_ONLY: [string, unknown[]][] = [
  ["decideOwnerRequest", ["x", "accepted", ""]], ["setShopStatus", ["SHOP", "approved", ""]], ["approveContract", ["CTR"]],
  ["rejectVersion", ["CTR", "no"]], ["setPricing", [{ feePct: 5, minMonthly: 1, firstContractFree: true }]],
  ["billShopPlans", []], ["confirmPlanPaid", ["x"]], ["waivePlanInvoice", ["x", "why"]], ["addLaunchEntry", [{ kind: "shop_interview", date: "2026-01-01" }]], ["removeLaunchEntry", ["x"]],
  ["confirmServiceFeePaid", ["x", {}]], ["waiveServiceFee", ["x", "reason"]], ["decideRefund", ["x", true, false, ""]],
  ["confirmPayout", ["x", true]], ["setFeature", ["intelligence", true]],
];

test("admin-only actions refuse everyone else", () => {
  const w = world();
  const cid = w.act("requestContract", [{ shopId: w.shopId, slot: 0, start: today(), months: 6 }], w.maker)!;
  for (const [name, args] of ADMIN_ONLY) {
    const a = args.map((x) => (x === "SHOP" ? w.shopId : x === "CTR" ? cid : x));
    for (const who of [w.owner, w.maker, w.stranger]) throwsLike(() => w.act(name, a, who), /InRaf team|can't do that/);
    throwsLike(() => w.act(name, a, visitor), /Sign in/);
  }
});

test("bad requests are refused", () => {
  const w = world();
  throwsLike(() => w.act("noSuchAction", [], w.admin), /Unknown action/);
  throwsLike(() => applyAction(w.s, "approveContract", "not-an-array" as never, w.admin), /Invalid request/);
  throwsLike(() => w.act("updateShop", [w.shopId, { name: "x".repeat(6000) }], w.owner), /too long/);
  throwsLike(() => w.act("updateShop", [w.shopId, { name: "Hijack" }], w.stranger), /can't do that/);
});

test("each person sees only their own business", () => {
  const w = world();
  const cid = w.act("requestContract", [{ shopId: w.shopId, slot: 0, start: today(), months: 6 }], w.maker)!;
  w.agree(cid, w.maker);
  const as = (who: typeof w.maker) => viewFor(w.s, who.me, who.principal, []);
  const stranger = as(w.stranger), anon = viewFor(w.s, null, "v:x", []), owner = as(w.owner), maker = as(w.maker);
  assert.equal(stranger.contracts.length, 0); assert.equal(stranger.invoices.length, 0); assert.equal(stranger.ledger.length, 0);
  assert.equal(anon.contracts.length, 0); assert.equal(anon.audit.length, 0);
  assert.equal(stranger.shops[0].registration, "", "other people's registration numbers are hidden");
  assert.equal(owner.contracts.length, 1); assert.equal(maker.contracts.length, 1);
  assert.equal(owner.audit.length, 0, "audit log is InRaf-only");
  assert.ok(as(w.admin).audit.length > 0);
});
