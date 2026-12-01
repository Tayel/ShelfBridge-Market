/**
 * Feature switches. Every new module is built behind one of these and stays OFF on inraf.com until the InRaf team
 * turns it on in Admin → Features, after it has been checked on staging. Turning a switch off hides the module
 * again without a deploy, and nothing it recorded is deleted. Unknown or missing switches count as off.
 */
import type { State } from "./types";

export const FEATURES = [
  { key: "map", label: "Map discovery", stage: 2, about: "Browse shops on a map of the city." },
  { key: "messaging", label: "Messaging", stage: 2, about: "Makers and shops write to each other about a shelf or a rental." },
  { key: "makerProfiles", label: "Maker brand profiles", stage: 2, about: "Public brand pages with products, categories and target customers." },
  { key: "salesReporting", label: "Shop sales reporting", stage: 2, about: "Shops report sales per product and month." },
  { key: "intelligence", label: "InRaf Intelligence", stage: 3, about: "Aggregated market dashboards from real marketplace records, shown only with enough data." },
  { key: "recommendations", label: "Placement recommendations", stage: 3, about: "Rules-based shop suggestions for makers. Never a promise of sales." },
  { key: "benchmarking", label: "Shop benchmarking", stage: 3, about: "Compare a shop with anonymised groups of similar shops." },
  { key: "subscriptions", label: "Subscriptions (Shop Pro, Maker plans)", stage: 4, about: "Paid plans. Needs a payment provider." },
  { key: "reports", label: "Paid market reports", stage: 4, about: "Quarterly and custom research built from aggregated data." },
  { key: "campaigns", label: "Brand campaigns", stage: 4, about: "Brands book coordinated placements across several shops." },
  { key: "wholesale", label: "Wholesale discovery", stage: 4, about: "Wholesalers and retailers discover makers and request introductions." },
] as const;

export type FeatureKey = (typeof FEATURES)[number]["key"];
export interface FeatureSetting { on: boolean; updatedAt: string; updatedBy: string }

export const isFeatureKey = (k: unknown): k is FeatureKey => FEATURES.some((f) => f.key === k);
export const featureOn = (s: Pick<State, "features">, key: FeatureKey) => s.features?.[key]?.on === true;
