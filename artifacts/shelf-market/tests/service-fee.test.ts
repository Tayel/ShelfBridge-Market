/** InRaf's placement fee: a % of rent with a minimum, frozen into each offer, with an optional free first rental. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { viewFor } from "../server/view";
import { buildAgreement } from "@/lib/agreement";
import { buildComplianceFeed } from "@/lib/feed";
import { feeStatus } from "@/lib/ops";
import { normalize } from "@/lib/state";
import { emptyState } from "@/lib/seed";
import { addDays, today } from "@/lib/util";
import type { State } from "@/lib/types";
import { person, throwsLike, world } from "./helpers";

test("service fee lifecycle", async (t) => {
  const { s, act, admin, owner, maker, maker2, shopId, contract, agree } = world();
  let c1 = "", c2 = "";
  // The optional launch offer (first rental free) at older rates, so both rules are covered.
  act("setPricing", [{ feePct: 8, minMonthly: 6, firstContractFree: true }], admin);

  await t.test("first rental is free", () => {
    c1 = act("requestContract", [{ shopId, slot: 0, start: today(), months: 6 }], maker)!;
    const fee = contract(c1).versions[0].snapshot.terms.serviceFee;
    assert.equal(fee?.waived, true); assert.equal(fee?.monthly, 0);
    agree(c1, maker);
    assert.equal(contract(c1).versions[0].status, "executed");
    assert.equal(s.serviceFees.filter((f) => f.contractId === c1).length, 0);
    assert.ok(buildAgreement(contract(c1), contract(c1).versions[0]).summary.some(([k, x]) => k === "InRaf placement fee" && x.startsWith("None")));
    assert.equal(s.invoices.filter((i) => i.contractId === c1 && i.kind === "rent").length, 6);
  });

  await t.test("second rental pays 8% with a 6.00 minimum", () => {
    c2 = act("requestContract", [{ shopId, slot: 1, start: today(), months: 6 }], maker)!;
    assert.equal(contract(c2).versions[0].snapshot.terms.serviceFee?.monthly, 6.4);
    act("counterOffer", [c2, "owner", { monthlyRent: 50, months: 6 }], owner);
    assert.equal(contract(c2).versions[0].snapshot.terms.serviceFee?.monthly, 6);
    const doc = buildAgreement(contract(c2), contract(c2).versions[0]);
    assert.ok(doc.summary.some(([k, x]) => k === "InRaf placement fee" && x.includes("EUR 6.00 a month")));
    assert.ok(doc.clauses.some((c) => c.paras.some((p) => p.includes("separate charge between the Token Holder and InRaf"))));
    agree(c2, maker);
    const f2 = s.serviceFees.filter((f) => f.contractId === c2);
    assert.equal(f2.length, 6); assert.ok(f2.every((f) => f.amount === 6));
    assert.ok(s.invoices.filter((i) => i.contractId === c2 && i.kind === "rent").every((i) => i.amount === 50), "rent to the shop is unchanged");
  });

  await t.test("paying, confirming and waiving", () => {
    const f2 = s.serviceFees.filter((f) => f.contractId === c2);
    throwsLike(() => act("reportServiceFeePaid", [f2[0].id, { paidOn: today(), method: "Bank transfer" }], owner), /Only the maker/);
    act("reportServiceFeePaid", [f2[0].id, { paidOn: today(), method: "Bank transfer", reference: "TRX1" }], maker);
    throwsLike(() => act("confirmServiceFeePaid", [f2[0].id, {}], owner), /InRaf team/);
    throwsLike(() => act("confirmServiceFeePaid", [f2[0].id, {}], maker), /InRaf team/);
    act("confirmServiceFeePaid", [f2[0].id, {}], admin);
    assert.equal(feeStatus(f2[0]), "paid"); assert.equal(f2[0].reference, "TRX1");
    assert.ok(s.ledger.some((e) => e.type === "service_fee_paid" && e.amount === 6));
    throwsLike(() => act("confirmServiceFeePaid", [f2[0].id, {}], admin), /already/);
    throwsLike(() => act("waiveServiceFee", [f2[1].id, "x"], admin), /reason/);
    act("waiveServiceFee", [f2[1].id, "Opening month goodwill"], admin);
    assert.equal(feeStatus(f2[1]), "waived");
    const notes = s.notifications.filter((n) => n.title === "Service fee received");
    assert.equal(notes.length, 1); assert.deepEqual(notes[0].userIds, ["u:maker"]);
  });

  await t.test("only the maker and InRaf see fee invoices", () => {
    assert.equal(viewFor(s, owner.me, owner.principal, []).serviceFees.length, 0);
    assert.equal(viewFor(s, maker.me, maker.principal, []).serviceFees.length, 6);
    assert.equal(viewFor(s, maker2.me, maker2.principal, []).serviceFees.length, 0);
  });

  await t.test("admin pricing is validated and never changes issued offers", () => {
    throwsLike(() => act("setPricing", [{ feePct: 10, minMonthly: 5, firstContractFree: true }], maker), /InRaf team/);
    throwsLike(() => act("setPricing", [{ feePct: 50, minMonthly: 5, firstContractFree: true }], admin), /between 0% and 20%/);
    throwsLike(() => act("setPricing", [{ feePct: 10, minMonthly: -1, firstContractFree: true }], admin), /minimum/);
    act("setPricing", [{ feePct: 10, minMonthly: 5, firstContractFree: true }], admin);
    assert.equal(s.pricing?.feePct, 10); assert.equal(s.pricing?.updatedBy, "admin@inraf.test");
    assert.equal(contract(c2).versions[0].snapshot.terms.serviceFee?.monthly, 6);
  });

  await t.test("a renewal pays today's fee", () => {
    act("newVersion", [c1, "renewal", { months: 6, monthlyRent: 80, note: "" }], maker);
    const rv = contract(c1).versions[1].snapshot.terms.serviceFee;
    assert.equal(rv?.waived, false); assert.equal(rv?.monthly, 8);
  });

  await t.test("ending a rental voids future unpaid fees only", () => {
    act("terminate", [c2, "Moving out"], maker);
    const f2 = s.serviceFees.filter((f) => f.contractId === c2);
    assert.equal(feeStatus(f2[0]), "paid");
    f2.filter((f) => f.dueDate > today() && !f.paidAt && !f.waived).forEach((f) => assert.equal(feeStatus(f), "void"));
  });

  await t.test("a withdrawn first request frees the free rental", () => {
    const d1 = act("requestContract", [{ shopId, slot: 2, start: today(), months: 6 }], maker2)!;
    assert.equal(contract(d1).versions[0].snapshot.terms.serviceFee?.waived, true);
    const d2 = act("requestContract", [{ shopId, slot: 3, start: today(), months: 6 }], maker2)!;
    assert.equal(contract(d2).versions[0].snapshot.terms.serviceFee?.waived, false);
    act("terminate", [d1, "Changed my mind"], maker2);
    const d3 = act("requestContract", [{ shopId, slot: 4, start: addDays(today(), 1), months: 6 }], maker2)!;
    assert.equal(contract(d3).versions[0].snapshot.terms.serviceFee?.waived, true);
  });

  await t.test("first-rental rule can be switched off", () => {
    act("setPricing", [{ feePct: 8, minMonthly: 6, firstContractFree: false }], admin);
    const e1 = act("requestContract", [{ shopId, slot: 5, start: today(), months: 6 }], person("maker3"))!;
    assert.equal(contract(e1).versions[0].snapshot.terms.serviceFee?.waived, false);
    // A version made before fees existed shows no fee text.
    const lv = contract(e1).versions[0]; delete lv.snapshot.terms.serviceFee;
    const lt = buildAgreement(contract(e1), lv);
    assert.ok(!lt.summary.some(([k]) => k === "InRaf placement fee"));
  });

  await t.test("feed and save/reload keep fees", () => {
    const feed = buildComplianceFeed(s, { live: true });
    assert.ok(feed.schema.endsWith("/v3"));
    assert.equal(feed.serviceFees.length, s.serviceFees.length);
    assert.ok(feed.contracts.some((c) => c.serviceFeeMonthly === 6));
    const back = normalize(JSON.parse(JSON.stringify(s)));
    assert.equal(back.serviceFees.length, s.serviceFees.length); assert.equal(back.pricing?.feePct, 8);
    assert.equal(normalize({ ...emptyState(), migratedFromV1: "x", shops: [{ id: "x" } as never] } as Partial<State>).serviceFees.length, 0);
  });
});
