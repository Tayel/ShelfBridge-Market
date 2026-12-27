/** The revenue model: placement fee, shop plans billed only while a shelf is rented, calculators, launch scorecard, card payments. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { viewFor } from "../server/view";
import { paidSession, settle, startCheckout } from "../server/stripe";
import { billShopPlans, platformRevenue } from "@/lib/billing";
import { makerEstimate, shopEstimate } from "@/lib/calculators";
import { launchMetrics } from "@/lib/launch";
import { buildAgreement } from "@/lib/agreement";
import { buildComplianceFeed } from "@/lib/feed";
import { DEFAULT_PRICING, pricingOf } from "@/lib/pricing";
import { planFor, planInvoiceStatus, trialEnd } from "@/lib/plans";
import { normalize } from "@/lib/state";
import { addDays, addMonths, today } from "@/lib/util";
import { person, throwsLike, world } from "./helpers";

const rent = (w: ReturnType<typeof world>, slot: number, who = w.maker) => {
  const id = w.act("requestContract", [{ shopId: w.shopId, slot, start: today(), months: 6 }], who)!;
  w.agree(id, who);
  return id;
};

test("every rental pays the placement fee: 10% of rent, at least 4.00", () => {
  const w = world();
  const id = rent(w, 0);
  assert.equal(w.contract(id).versions[0].snapshot.terms.serviceFee?.monthly, 8);
  assert.equal(w.s.serviceFees.length, 6);
  const c = w.act("requestContract", [{ shopId: w.shopId, slot: 1, start: today(), months: 6, model: "consignment", offer: { sharePct: 20 } }], w.maker)!;
  assert.equal(w.contract(c).versions[0].snapshot.terms.serviceFee?.monthly, 4);
});

test("fee settings saved for the old model are ignored", () => {
  assert.equal(pricingOf({ pricing: { feePct: 8, minMonthly: 6, firstContractFree: true } }).feePct, DEFAULT_PRICING.feePct);
});

test("no rental, no bill; then a free month; then one invoice a month", () => {
  const w = world();
  assert.equal(billShopPlans(w.s, addDays(today(), 400)), 0);
  rent(w, 0);
  const free = trialEnd(today());
  assert.equal(billShopPlans(w.s, addDays(free, -1)), 0, "nothing in the first 30 days");
  assert.equal(billShopPlans(w.s, free), 1);
  assert.equal(billShopPlans(w.s, free), 0, "running again bills nothing twice");
  const [f] = w.s.planInvoices;
  assert.equal(f.amount, 19); assert.equal(f.plan, "starter"); assert.equal(f.periodStart, free); assert.equal(f.rentals, 1);
  // A missed run catches up, and months after the 6-month rental ended aren't billed.
  billShopPlans(w.s, addMonths(today(), 12));
  assert.equal(w.s.planInvoices.length, 6 - 1 + (addMonths(free, 5) < addMonths(today(), 6) ? 1 : 0));
  assert.ok(w.s.planInvoices.every((x) => x.periodStart < addMonths(today(), 6)));
});

test("a rental that ended stops the plan", () => {
  const w = world(); const id = rent(w, 0);
  w.act("terminate", [id, "Moving out"], w.owner);
  assert.equal(billShopPlans(w.s, addDays(today(), 60)), 0);
});

test("a plan has room for so many rentals, and only the owner changes it", () => {
  const w = world();
  rent(w, 0); rent(w, 1); rent(w, 2);
  const c4 = w.act("requestContract", [{ shopId: w.shopId, slot: 3, start: today(), months: 6 }], w.maker2)!;
  throwsLike(() => w.act("sign", [c4, "owner", "Owner Name", false, {}], w.owner), /covers 3 rentals at once. Move to Growth/);
  throwsLike(() => w.act("setShopPlan", [w.shopId, "growth"], w.maker), /Only the store owner/);
  throwsLike(() => w.act("setShopPlan", [w.shopId, "gold"], w.owner), /one of the plans/);
  w.act("setShopPlan", [w.shopId, "growth"], w.owner);
  w.agree(c4, w.maker2);
  throwsLike(() => w.act("setShopPlan", [w.shopId, "starter"], w.owner), /has 4 rentals/);
  billShopPlans(w.s, trialEnd(today()));
  assert.equal(w.s.planInvoices[0].amount, 39);
});

test("a price change doesn't touch the price a shop already agreed", () => {
  const w = world(); rent(w, 0);
  w.act("setPricing", [{ feePct: 10, minMonthly: 4, firstContractFree: false, planPrices: { starter: 25 } }], w.admin);
  billShopPlans(w.s, trialEnd(today()));
  assert.equal(w.s.planInvoices[0].amount, 19);
  throwsLike(() => w.act("setPricing", [{ feePct: 10, minMonthly: 4, firstContractFree: false, planPrices: { starter: 9000 } }], w.admin), /between 0 and 500/);
});

test("reporting, confirming and waiving a plan invoice", () => {
  const w = world(); rent(w, 0);
  billShopPlans(w.s, addMonths(trialEnd(today()), 1));
  const [a, b] = w.s.planInvoices;
  throwsLike(() => w.act("reportPlanPaid", [a.id, { paidOn: today(), method: "Bank transfer" }], w.maker), /Only the store owner/);
  w.act("reportPlanPaid", [a.id, { paidOn: today(), method: "Bank transfer", reference: "T1" }], w.owner);
  throwsLike(() => w.act("confirmPlanPaid", [a.id, {}], w.owner), /InRaf team/);
  w.act("confirmPlanPaid", [a.id, {}], w.admin);
  assert.equal(planInvoiceStatus(a), "paid"); assert.equal(a.reference, "T1");
  throwsLike(() => w.act("confirmPlanPaid", [a.id, {}], w.admin), /already/);
  w.act("waivePlanInvoice", [b.id, "Pilot shop"], w.admin);
  assert.equal(planInvoiceStatus(b), "waived");
  const got = w.s.notifications.find((n) => n.title === "Plan payment received");
  assert.deepEqual(got?.userIds, ["u:owner"]);
  assert.equal(platformRevenue(w.s).received, 19);
});

test("plans are private to the shop and InRaf, the launch log to InRaf", () => {
  const w = world(); rent(w, 0); billShopPlans(w.s, trialEnd(today()));
  w.act("addLaunchEntry", [{ kind: "shop_interview", date: today(), value: 1, note: "Private note" }], w.admin);
  const see = (a: typeof w.owner) => viewFor(w.s, a.me, a.principal, []);
  assert.equal(see(w.owner).planInvoices.length, 1); assert.equal(see(w.maker).planInvoices.length, 0);
  assert.equal(see(w.maker).shops[0].plan, undefined); assert.equal(see(w.owner).shops[0].plan?.id, "starter");
  assert.equal(see(w.owner).launch, undefined); assert.equal(see(w.admin).launch?.length, 1);
  assert.ok(!see(w.maker).ledger.some((e) => e.type === "plan_paid"));
  const back = normalize(JSON.parse(JSON.stringify(w.s)));
  assert.equal(back.planInvoices.length, 1); assert.equal(back.launch?.length, 1);
  const feed = buildComplianceFeed(w.s, { live: true });
  assert.equal(feed.currency, "EUR"); assert.equal(feed.planInvoices.length, 1); assert.equal(feed.contracts[0].currency, "EUR");
});

test("new agreements are in euros and disclose both InRaf charges", () => {
  const w = world(); const c = w.contract(rent(w, 0));
  const text = JSON.stringify(buildAgreement(c, c.versions[0]));
  assert.ok(!text.includes("USD")); assert.match(text, /EUR 80\.00/); assert.match(text, /InRaf shop plan/); assert.match(text, /Unsold goods belong to the Token Holder/);
});

test("shop calculator", () => {
  const p = DEFAULT_PRICING;
  assert.deepEqual(shopEstimate({ spaces: 4, rent: 55, occupancyPct: 75 }, p), { rented: 3, gross: 165, plan: "starter", planCost: 19, net: 146, grossYear: 1980, firstYearNet: 1771 });
  assert.equal(shopEstimate({ spaces: 4, rent: 55, occupancyPct: 0 }, p).planCost, 0);
  assert.equal(shopEstimate({ spaces: 10, rent: 50, occupancyPct: 90 }, p).plan, "professional");
  assert.equal(shopEstimate({ spaces: NaN, rent: -5, occupancyPct: 500 }, p).gross, 0);
  assert.equal(planFor(3), "starter"); assert.equal(planFor(4), "growth"); assert.equal(planFor(9), "professional");
});

test("maker calculator", () => {
  const p = DEFAULT_PRICING;
  const m = makerEstimate({ price: 18, cost: 6, rent: 55, units: 12 }, p);
  assert.equal(m.fee, 5.5); assert.equal(m.revenue, 216); assert.equal(m.profit, 216 - 72 - 60.5); assert.equal(m.breakEven, 6);
  // Break-even really is the first volume that doesn't lose money.
  assert.ok(makerEstimate({ price: 18, cost: 6, rent: 55, units: 6 }, p).profit >= 0);
  assert.ok(makerEstimate({ price: 18, cost: 6, rent: 55, units: 5 }, p).profit < 0);
  assert.equal(makerEstimate({ price: 5, cost: 6, rent: 55, units: 100 }, p).breakEven, null);
  assert.equal(makerEstimate({ price: 20, cost: 8, rent: 0, units: 10, sharePct: 20 }, p).profit, 200 - 80 - 40 - 4);
});

test("launch scorecard counts records and logged entries", () => {
  const w = world(); rent(w, 0);
  const m = (id: string) => launchMetrics(w.s).find((x) => x.id === id)!;
  assert.equal(m("pilots").actual, 1); assert.equal(m("rentals").actual, 1); assert.equal(m("renewal").actual, null);
  w.act("addLaunchEntry", [{ kind: "shop_interview", date: today(), value: 1 }], w.admin);
  w.act("addLaunchEntry", [{ kind: "maker_interview", date: today(), value: 0 }], w.admin);
  const id = w.act("addLaunchEntry", [{ kind: "marketing_cost", date: today(), value: 120 }], w.admin)!;
  assert.equal(m("willing").actual, 50); assert.equal(m("cac").actual, 120);
  throwsLike(() => w.act("addLaunchEntry", [{ kind: "maker_score", date: today(), value: 11 }], w.admin), /1 to 10/);
  w.act("removeLaunchEntry", [id], w.admin);
  assert.equal(m("costs").actual, 0);
});

test("card payments: checked with Stripe, for the exact amount, once", async () => {
  const w = world(); rent(w, 0); billShopPlans(w.s, trialEnd(today()));
  const inv = w.s.planInvoices[0]; const sid = "cs_test_abcdefghijklmnop";
  const calls: { url: string; body?: string }[] = [];
  let session: Record<string, unknown> = { id: sid, url: "https://checkout.stripe.com/x", payment_status: "paid", currency: "eur", amount_total: 1900, metadata: { invoice: inv.id } };
  const fake = (async (url: string, init: RequestInit) => { calls.push({ url, body: init.body as string }); return new Response(JSON.stringify(session)); }) as unknown as typeof fetch;
  delete process.env.STRIPE_SECRET_KEY;
  await assert.rejects(startCheckout(w.s, inv.id, w.owner.me!, "https://x.test", fake), /aren't open yet/);
  assert.equal(await paidSession(sid, fake), null); assert.equal(calls.length, 0);
  process.env.STRIPE_SECRET_KEY = "sk_test_unit";
  try {
    await assert.rejects(startCheckout(w.s, inv.id, person("someone").me!, "https://x.test", fake), /not found/i);
    assert.equal(await startCheckout(w.s, inv.id, w.owner.me!, "https://x.test", fake), "https://checkout.stripe.com/x");
    assert.match(calls[0].body!, /unit_amount%5D=1900/);
    session = { ...session, payment_status: "unpaid" }; assert.equal(await paidSession(sid, fake), null);
    session = { ...session, payment_status: "paid", currency: "usd" }; assert.equal(await paidSession(sid, fake), null);
    assert.equal(await paidSession("../account", fake), null);
    session = { ...session, currency: "eur" };
    const paid = (await paidSession(sid, fake))!;
    assert.equal(settle(w.s, { ...paid, cents: 100 }), false); assert.equal(planInvoiceStatus(inv), "due");
    assert.equal(settle(w.s, paid), true); assert.equal(settle(w.s, paid), false);
    assert.equal(w.s.ledger.filter((e) => e.type === "plan_paid").length, 1);
    assert.equal(w.s.audit.filter((e) => e.action === "stripe.unmatched").length, 0, "the same payment reported twice is not a second payment");
    settle(w.s, { ...paid, session: "cs_test_secondpayment123" });
    assert.equal(w.s.audit.filter((e) => e.action === "stripe.unmatched").length, 1);
  } finally { delete process.env.STRIPE_SECRET_KEY; }
});
