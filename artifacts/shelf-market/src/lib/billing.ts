/**
 * Billing for shop plans, and recording InRaf's own money. Rules live in src/lib/plans.ts.
 * InRaf bills only its own charges (shop plans and placement fees); rent and sales money never pass through here.
 */
import type { PlanId, PlanInvoice, Shop, State } from "./types";
import { DemoError, ROLE_LABEL, _internal, audit, notify } from "./ops";
import { PLANS, PLAN_DUE_DAYS, firstRentalStart, isPlanId, planInvoiceStatus, planOf, planPrice, rentalsHeld, rentalsOn, trialEnd } from "./plans";
import { pricingOf } from "./pricing";
import { longDate } from "./agreement";
import { addDays, addMonths, nowIso, round2, today, uid } from "./util";

function fail(m: string): never { throw new DemoError(m); }
const shopOf = (s: State, id: string) => s.shops.find((x) => x.id === id) ?? fail("Store not found.");
const invoiceOf = (s: State, id: string) => (s.planInvoices ?? []).find((x) => x.id === id) ?? fail("Plan invoice not found.");

/** The owner picks a plan. The price of the day is fixed for the shop until it changes plan. */
export function setShopPlan(s: State, shopId: string, plan: PlanId) {
  const shop = shopOf(s, shopId);
  if (!isPlanId(plan)) fail("Choose one of the plans.");
  if (shop.plan?.id === plan) fail(`${shop.name} is already on the ${PLANS[plan].name} plan.`);
  const max = PLANS[plan].maxRentals; const held = rentalsHeld(s, shop.id);
  if (max !== null && held > max) fail(`${shop.name} has ${held} rentals and the ${PLANS[plan].name} plan covers ${max}.`);
  const monthly = planPrice(pricingOf(s), plan); const from = shop.plan?.id;
  shop.plan = { id: plan, monthly, since: nowIso() };
  audit(s, ROLE_LABEL.owner, "plan.chosen", shop.id, `${shop.name}: ${PLANS[plan].name}, ${monthly.toFixed(2)}/month${from ? ` (was ${PLANS[from].name})` : ""}`);
}

/**
 * Creates every plan invoice that has fallen due and doesn't exist yet. Safe to run as often as you like: each shop
 * has at most one invoice per billing month. A month is billed only if a rental was in force on its first day.
 */
export function billShopPlans(s: State, day = today()): number {
  s.planInvoices ??= [];
  let made = 0;
  for (const shop of s.shops) {
    if (shop.seeded) continue;
    const first = firstRentalStart(s, shop.id);
    if (!first) continue;
    const anchor = trialEnd(first);
    for (let i = 0; i < 240; i++) {
      const start = addMonths(anchor, i);
      if (start > day) break;
      if (s.planInvoices.some((f) => f.shopId === shop.id && f.periodStart === start)) continue;
      const rentals = rentalsOn(s, shop.id, start);
      if (!rentals) continue;
      const plan = planOf(shop); const amount = round2(shop.plan?.monthly ?? planPrice(pricingOf(s), plan));
      if (amount <= 0) continue;
      const f: PlanInvoice = {
        id: uid("pln"), ref: _internal.nextRef(s, "PLN"), shopId: shop.id, plan, rentals, amount,
        label: `${PLANS[plan].name} plan, ${longDate(start)} to ${longDate(addDays(addMonths(start, 1), -1))}`,
        periodStart: start, dueDate: addDays(day > start ? day : start, PLAN_DUE_DAYS), createdAt: nowIso(),
      };
      s.planInvoices.push(f); made++;
      audit(s, "System", "plan.invoiced", f.ref, `${shop.name}: ${f.label}, ${amount.toFixed(2)} for ${rentals} rental(s) in force`);
      _internal.notifyShop(s, shop, "InRaf plan invoice", `${f.ref} for ${shop.name}: ${f.label}, €${amount.toFixed(2)}, due ${longDate(f.dueDate)}.`, "/owner-dashboard?tab=money");
    }
  }
  return made;
}

function open(f: PlanInvoice) {
  const st = planInvoiceStatus(f);
  if (st === "paid") fail("This invoice is already confirmed as paid.");
  if (st === "waived") fail("This invoice was waived.");
  if (st === "void") fail("This invoice was cancelled.");
}
const shopFor = (s: State, f: PlanInvoice): Shop => shopOf(s, f.shopId);

export function reportPlanPaid(s: State, id: string, a: { paidOn: string; method: string; reference?: string }) {
  const f = invoiceOf(s, id); open(f);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.paidOn ?? "") || a.paidOn > today()) fail("Enter the date you paid (not in the future).");
  f.reported = { at: nowIso(), paidOn: a.paidOn, method: _internal.methodOk(a.method), reference: _internal.refOk(a.reference) };
  audit(s, ROLE_LABEL.owner, "plan.reported", f.ref, `${f.label}: paid ${a.paidOn} by ${f.reported.method}`);
  notify(s, "admin", "Plan payment reported", `${shopFor(s, f).name} says ${f.ref} (€${f.amount.toFixed(2)}) was paid on ${longDate(a.paidOn)}. Confirm once it has arrived.`, "/admin?tab=revenue");
}

export function confirmPlanPaid(s: State, id: string, a: { method?: string; reference?: string } = {}, actor = ROLE_LABEL.admin) {
  const f = invoiceOf(s, id); open(f);
  f.paidAt = nowIso(); f.method = _internal.methodOk(a.method ?? f.reported?.method); f.reference = _internal.refOk(a.reference ?? f.reported?.reference); f.receiptRef = _internal.nextRef(s, "RCPT");
  // No maker on this entry: a plan is between the shop and InRaf.
  _internal.ledger(s, { type: "plan_paid", amount: f.amount, shopId: f.shopId, holderId: "", memo: `${f.ref} ${f.label} — paid to InRaf by ${f.method}${f.reference ? ` (${f.reference})` : ""}` });
  audit(s, actor, "plan.confirmed", f.ref, `Receipt ${f.receiptRef}: ${f.method}${f.reference ? ` ${f.reference}` : ""}`);
  _internal.notifyShop(s, shopFor(s, f), "Plan payment received", `InRaf received ${f.ref} (${f.label}, €${f.amount.toFixed(2)}). Receipt ${f.receiptRef}.`, "/owner-dashboard?tab=money");
}

export function waivePlanInvoice(s: State, id: string, reason: string) {
  const f = invoiceOf(s, id); open(f);
  const why = String(reason ?? "").trim().slice(0, 300);
  if (why.length < 3) fail("Give a short reason for waiving the invoice.");
  f.waived = { at: nowIso(), reason: why };
  audit(s, ROLE_LABEL.admin, "plan.waived", f.ref, why);
  _internal.notifyShop(s, shopFor(s, f), "Plan invoice waived", `InRaf waived ${f.ref} (${f.label}): ${why}`, "/owner-dashboard?tab=money");
}

/** InRaf's own income: what is agreed per month, what was billed, and what has actually been received. */
export function platformRevenue(s: State, day = today()) {
  const month = day.slice(0, 7);
  const fees = s.serviceFees ?? [], plans = s.planInvoices ?? [];
  const sum = (xs: { amount: number }[]) => round2(xs.reduce((a, x) => a + x.amount, 0));
  const live = <T extends { waived?: unknown; voidedAt?: string }>(xs: T[]) => xs.filter((x) => !x.waived && !x.voidedAt);
  const shops = s.shops.filter((x) => rentalsOn(s, x.id, day) > 0);
  const billable = shops.filter((x) => { const f = firstRentalStart(s, x.id); return !!f && trialEnd(f) <= day; });
  return {
    activeShops: shops.length, payingShops: billable.length, trialShops: shops.length - billable.length,
    /** Plans of shops past their free month with a rental in force today. Agreed, not necessarily paid. */
    mrr: round2(billable.reduce((a, x) => a + (x.plan?.monthly ?? planPrice(pricingOf(s), planOf(x))), 0)),
    feesThisMonth: sum(live(fees).filter((f) => f.dueDate.slice(0, 7) === month)),
    plansThisMonth: sum(live(plans).filter((f) => f.periodStart.slice(0, 7) === month)),
    received: round2(sum(fees.filter((f) => f.paidAt)) + sum(plans.filter((f) => f.paidAt))),
    receivedThisMonth: round2(sum(fees.filter((f) => f.paidAt?.slice(0, 7) === month)) + sum(plans.filter((f) => f.paidAt?.slice(0, 7) === month))),
    overdue: round2(sum(live(fees).filter((f) => !f.paidAt && f.dueDate < day)) + sum(live(plans).filter((f) => !f.paidAt && f.dueDate < day))),
    byPlan: { starter: 0, growth: 0, professional: 0, ...Object.fromEntries((["starter", "growth", "professional"] as PlanId[]).map((p) => [p, billable.filter((x) => planOf(x) === p).length])) } as Record<PlanId, number>,
  };
}
