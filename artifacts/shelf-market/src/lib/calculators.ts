/**
 * The two calculators on the website, as plain functions so the same sums are tested, shown and explained.
 * Both give estimates from the visitor's own numbers. They never assume a sale, a tenant or a result.
 */
import type { PlanId, PlatformPricing } from "./types";
import { PLANS, planFor, planPrice } from "./plans";
import { monthlyFee } from "./pricing";
import { round2 } from "./util";

const n = (x: number, min: number, max: number) => (Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : min);

export interface ShopEstimate { rented: number; gross: number; plan: PlanId | null; planCost: number; net: number; grossYear: number; firstYearNet: number }
/** A shop's month: spaces × occupancy rented at the average rent, less the InRaf plan that covers them. */
export function shopEstimate(a: { spaces: number; rent: number; occupancyPct: number }, p: Pick<PlatformPricing, "planPrices">): ShopEstimate {
  const spaces = Math.floor(n(a.spaces, 0, 200)); const rent = n(a.rent, 0, 10_000); const occ = n(a.occupancyPct, 0, 100);
  // Whole shelves only: half a rented shelf earns nothing.
  const rented = Math.floor((spaces * occ) / 100 + 1e-9);
  const gross = round2(rented * rent);
  const plan = rented > 0 ? planFor(rented) : null;
  const planCost = plan ? planPrice(p, plan) : 0;
  return { rented, gross, plan, planCost, net: round2(gross - planCost), grossYear: round2(gross * 12), firstYearNet: round2(gross * 12 - planCost * 11) };
}
export const planLabelOf = (id: PlanId) => PLANS[id].name;

export interface MakerEstimate { revenue: number; productCosts: number; rent: number; fee: number; shopShare: number; fixed: number; profit: number; perUnit: number; /** null: no volume breaks even at this price */ breakEven: number | null }
/** A maker's month on one shelf: sales less product cost, rent, the shop's share if any, and InRaf's fee. */
export function makerEstimate(a: { price: number; cost: number; rent: number; units: number; sharePct?: number }, p: Pick<PlatformPricing, "feePct" | "minMonthly">): MakerEstimate {
  const price = n(a.price, 0, 100_000), cost = n(a.cost, 0, 100_000), rent = n(a.rent, 0, 10_000), units = Math.floor(n(a.units, 0, 100_000));
  const share = n(a.sharePct ?? 0, 0, 90);
  const fee = monthlyFee(rent, p.feePct, p.minMonthly);
  const revenue = round2(price * units), productCosts = round2(cost * units), shopShare = round2((revenue * share) / 100);
  const fixed = round2(rent + fee);
  const perUnit = round2(price - cost - (price * share) / 100);
  return { revenue, productCosts, rent, fee, shopShare, fixed, profit: round2(revenue - productCosts - shopShare - fixed), perUnit, breakEven: perUnit > 0 ? Math.ceil(fixed / perUnit - 1e-9) : null };
}
