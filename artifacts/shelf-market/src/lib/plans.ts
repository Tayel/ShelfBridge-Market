/**
 * InRaf's shop plans (revenue model of December 2026). A shop lists free and pays nothing until a maker is renting one
 * of its shelves. From its first rental the shop has a free first month, then pays a flat monthly plan sized by how
 * many rentals run at once. In a month with no rental in force there is no bill. Every plan has the same tools.
 *
 * The plan is InRaf's charge to the shop, for the software and the admin it saves. The maker's placement fee
 * (src/lib/pricing.ts) is a separate charge to the maker, for finding and holding the shelf. Rent goes directly from
 * the maker to the shop and InRaf takes no commission on sales, so nobody pays twice for the same thing.
 */
import type { Contract, PlanId, PlanInvoice, PlatformPricing, Shop, State } from "./types";
import { addDays, today } from "./util";
import { msg } from "../i18n/core";

/** Agreements issued from this template edition on were agreed with the shop plan in place; older ones never trigger it. */
export const PLAN_TEMPLATE = 4;
export const PLAN_IDS: readonly PlanId[] = ["starter", "growth", "professional"];
export const PLANS: Record<PlanId, { id: PlanId; name: string; /** rentals in force at once; null = no limit */ maxRentals: number | null; price: number; fits: string }> = {
  starter: { id: "starter", name: msg("Starter"), maxRentals: 3, price: 19, fits: msg("A shelf or two to spare") },
  growth: { id: "growth", name: msg("Growth"), maxRentals: 8, price: 39, fits: msg("A wall or corner for local makers") },
  professional: { id: "professional", name: msg("Professional"), maxRentals: null, price: 69, fits: msg("Shops built around many makers") },
};
/** Days without a plan charge, counted from the start of the shop's first rental. */
export const PLAN_TRIAL_DAYS = 30;
/** Days the shop has to pay a plan invoice. */
export const PLAN_DUE_DAYS = 7;
export const PLAN_PRICE_RANGE = [0, 500] as const;

export const isPlanId = (x: unknown): x is PlanId => PLAN_IDS.includes(x as PlanId);
/** Today's monthly price of a plan: the admin console's figure, or the default. */
export const planPrice = (p: Pick<PlatformPricing, "planPrices">, id: PlanId) => p.planPrices?.[id] ?? PLANS[id].price;

/** The smallest plan that covers this many rentals at once. */
export const planFor = (rentals: number): PlanId => PLAN_IDS.find((id) => PLANS[id].maxRentals === null || rentals <= PLANS[id].maxRentals!)!;

/** Whether an agreement with the shop plan in place was in force on a day. */
export function inForceOn(c: Contract, day: string): boolean {
  if (c.terminatedAt && c.terminatedAt.slice(0, 10) <= day) return false;
  return c.versions.some((v) => (v.status === "executed" || v.status === "superseded") && (v.offer?.template ?? 1) >= PLAN_TEMPLATE
    && v.snapshot.terms.start <= day && day < v.snapshot.terms.end);
}

/** Rentals that count towards the plan on a day. */
export const rentalsOn = (s: Pick<State, "contracts">, shopId: string, day = today()) => s.contracts.filter((c) => c.shopId === shopId && inForceOn(c, day)).length;

/** Rentals signed and not ended, including ones that start later: what a plan must have room for. */
export const rentalsHeld = (s: Pick<State, "contracts">, shopId: string, exceptId?: string) => s.contracts.filter((c) =>
  c.id !== exceptId && c.shopId === shopId && !c.terminatedAt
  && c.versions.some((v) => v.status === "executed" && (v.offer?.template ?? 1) >= PLAN_TEMPLATE && v.snapshot.terms.end > today())).length;

/** The first day of the shop's first rental under a plan, which starts the free month. */
export function firstRentalStart(s: Pick<State, "contracts">, shopId: string): string | null {
  const starts = s.contracts.filter((c) => c.shopId === shopId).flatMap((c) => c.versions
    .filter((v) => (v.status === "executed" || v.status === "superseded") && (v.offer?.template ?? 1) >= PLAN_TEMPLATE)
    .map((v) => v.snapshot.terms.start));
  return starts.length ? starts.sort()[0] : null;
}
export const trialEnd = (firstStart: string) => addDays(firstStart, PLAN_TRIAL_DAYS);

export const planOf = (shop: Pick<Shop, "plan">): PlanId => shop.plan?.id ?? "starter";
export const roomLeft = (s: Pick<State, "contracts">, shop: Shop, exceptId?: string) => {
  const max = PLANS[planOf(shop)].maxRentals;
  return max === null ? Infinity : max - rentalsHeld(s, shop.id, exceptId);
};

export const planInvoiceStatus = (f: Pick<PlanInvoice, "paidAt" | "voidedAt" | "waived" | "dueDate">): "paid" | "waived" | "void" | "overdue" | "due" =>
  f.voidedAt ? "void" : f.waived ? "waived" : f.paidAt ? "paid" : f.dueDate < today() ? "overdue" : "due";
