/**
 * InRaf's placement fee. Makers browse and apply free. When a rental is signed, the maker (Token Holder) pays InRaf a
 * monthly fee: a percentage of the monthly rent with a minimum. It is InRaf's own charge, set out in the offer before
 * acceptance and invoiced separately from the rent, which goes directly to the shop. The InRaf team can change the
 * percentage, the minimum and an optional "first rental free" offer in the admin console; a change applies to new
 * requests only, never to an offer already made. The shop's side of the model is in src/lib/plans.ts.
 *
 * Why 10% and not 5–8%: 5% of a EUR 55 shelf is EUR 2.75 a month, less than one support message costs. Why no free
 * first rental by default: most makers will only ever have one or two, so it gave away most of the income.
 */
import type { Contract, PlatformPricing, ServiceFeeTerms, State } from "./types";
import { round2 } from "./util";
import { t } from "../i18n/core";

/** Amounts are in EUR like every amount on InRaf. */
export const PRICING_EDITION = 2;
export const DEFAULT_PRICING: PlatformPricing = { feePct: 10, minMonthly: 4, firstContractFree: false, edition: PRICING_EDITION };
/** The range the admin console accepts, so a typo can't publish a 90% fee. */
export const FEE_PCT_RANGE = [0, 20] as const;
export const MIN_FEE_RANGE = [0, 50] as const;

export const pricingOf = (s: Pick<State, "pricing">): PlatformPricing => ({ ...DEFAULT_PRICING, ...(s.pricing?.edition === PRICING_EDITION ? s.pricing : {}) });

/** Monthly fee for a rent under these settings: the percentage of the rent, never below the minimum. */
export const monthlyFee = (rent: number, pct: number, min: number) => round2(Math.max((Math.max(0, rent) * pct) / 100, min));

/**
 * Whether this maker has already used the free first rental: another contract of theirs is in force or was in force,
 * or is still being agreed with the waiver on it. A request that was declined, withdrawn or rejected frees it again.
 */
export function firstRentalUsed(s: Pick<State, "contracts">, holderId: string, exceptContractId?: string) {
  return s.contracts.some((c: Contract) => c.id !== exceptContractId && c.holderId === holderId && (
    c.versions.some((v) => v.status === "executed" || v.status === "superseded")
    || (!c.terminatedAt && c.versions.some((v) => v.status === "awaiting" && !!v.snapshot.terms.serviceFee?.waived))
  ));
}

/** The fee a new request (or a counter-offer on it) carries, frozen into the contract snapshot. */
export function serviceFeeFor(s: Pick<State, "contracts" | "pricing">, holderId: string, rent: number, contractId?: string): ServiceFeeTerms {
  const p = pricingOf(s);
  const waived = p.firstContractFree && !firstRentalUsed(s, holderId, contractId);
  return { pct: p.feePct, minMonthly: p.minMonthly, monthly: waived ? 0 : monthlyFee(rent, p.feePct, p.minMonthly), waived };
}

/** A renewal is a further rental, so it pays the fee at today's settings. */
export function renewalFee(s: Pick<State, "pricing">, rent: number): ServiceFeeTerms {
  const p = pricingOf(s);
  return { pct: p.feePct, minMonthly: p.minMonthly, monthly: monthlyFee(rent, p.feePct, p.minMonthly), waived: false };
}

/** An amendment keeps the settings agreed in force and only recalculates the amount for the new rent. */
export function amendedFee(prev: ServiceFeeTerms, rent: number): ServiceFeeTerms {
  return { ...prev, monthly: prev.waived ? 0 : monthlyFee(rent, prev.pct, prev.minMonthly) };
}

/** One-line description used on screens and in the agreement summary. */
export function describeFee(f: ServiceFeeTerms, money: (n: number) => string) {
  if (f.waived) return t("No InRaf fee: first rental on InRaf");
  return t("{amount} a month ({pct}% of the monthly rent, minimum {min})", { amount: money(f.monthly), pct: f.pct, min: money(f.minMonthly) });
}
