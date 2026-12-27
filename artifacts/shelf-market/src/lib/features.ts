/**
 * Feature switches. Every new module is built behind one of these and stays OFF on inraf.com until the InRaf team
 * turns it on in Admin → Features, after it has been checked on staging. Turning a switch off hides the module
 * again without a deploy, and nothing it recorded is deleted. Unknown or missing switches count as off.
 */
import { msg } from "../i18n/core";
import type { State } from "./types";

export const FEATURES = [
  { key: "map", label: msg("Map discovery"), stage: 2, about: msg("Browse shops on a map of the city.") },
  { key: "messaging", label: msg("Messaging"), stage: 2, about: msg("Makers and shops write to each other about a shelf or a rental.") },
  { key: "makerProfiles", label: msg("Maker brand profiles"), stage: 2, about: msg("Public brand pages with products, categories and target customers.") },
  { key: "salesReporting", label: msg("Shop sales reporting"), stage: 2, about: msg("Shops report sales per product and month.") },
  { key: "intelligence", label: msg("InRaf Intelligence"), stage: 3, about: msg("Aggregated market dashboards from real marketplace records, shown only with enough data.") },
  { key: "recommendations", label: msg("Placement recommendations"), stage: 3, about: msg("Rules-based shop suggestions for makers. Never a promise of sales.") },
  { key: "benchmarking", label: msg("Shop benchmarking"), stage: 3, about: msg("Compare a shop with anonymised groups of similar shops.") },
  { key: "subscriptions", label: msg("Paid extras for makers"), stage: 4, about: msg("Optional paid tools for makers. Shop plans are separate and already on. Not planned until makers ask for them.") },
  { key: "reports", label: msg("Paid market reports"), stage: 4, about: msg("Quarterly and custom research built from aggregated data.") },
  { key: "campaigns", label: msg("Brand campaigns"), stage: 4, about: msg("Brands book coordinated placements across several shops.") },
  { key: "wholesale", label: msg("Wholesale discovery"), stage: 4, about: msg("Wholesalers and retailers discover makers and request introductions.") },
] as const;

export type FeatureKey = (typeof FEATURES)[number]["key"];
export interface FeatureSetting { on: boolean; updatedAt: string; updatedBy: string }

export const isFeatureKey = (k: unknown): k is FeatureKey => FEATURES.some((f) => f.key === k);
export const featureOn = (s: Pick<State, "features">, key: FeatureKey) => s.features?.[key]?.on === true;
