import { categoryLabel, countryName, type Product } from "./data";
import { intlTag, t } from "../i18n/core";
import type { Shop } from "./store";

export interface Check { id: string; label: string; ok: boolean; note: string; }

const TODAY = () => new Date();

/** Illustrative sample checks only. Not legal or regulatory clearance. */
export function runChecks(p: Product, shop: Shop, origin: string): Check[] {
  const minExpiry = new Date(TODAY().getTime() + 60 * 864e5);
  const exp = p.expiry ? new Date(p.expiry) : null;
  const policyHit =
    (shop.restrictions.includes("no-plastic") && p.tags?.includes("plastic")) ||
    (shop.restrictions.includes("no-animal-test") && p.tags?.includes("animal-test")) ||
    (shop.restrictions.includes("fair-trade") && !p.tags?.includes("fair-trade"));
  const country = (c: string) => t(countryName(c));
  const category = t(categoryLabel(p.category));
  const date = (d: Date) => d.toLocaleDateString(intlTag());
  return [
    { id: "origin", label: t("Origin"), ok: p.origins.includes(origin), note: p.origins.includes(origin) ? t("Made in {country}", { country: country(origin) }) : t("Not sourced from {country}", { country: country(origin) }) },
    { id: "dest", label: t("Destination"), ok: !p.blockedIn?.includes(shop.country), note: p.blockedIn?.includes(shop.country) ? t("Restricted in {country} (sample rule)", { country: country(shop.country) }) : t("Sample rule passes for {country}", { country: country(shop.country) }) },
    { id: "cat", label: t("Category"), ok: shop.categories.includes(p.category), note: shop.categories.includes(p.category) ? category : t("Shop doesn't take {category}", { category: category.toLowerCase() }) },
    { id: "exp", label: t("Expiry"), ok: !exp || exp > minExpiry, note: !exp ? t("Not perishable") : exp > minExpiry ? t("Good until {date}", { date: date(exp) }) : exp < TODAY() ? t("Expired {date}", { date: date(exp) }) : t("Expires within 60 days") },
    { id: "policy", label: t("Store policy"), ok: !policyHit, note: policyHit ? t("Conflicts with shop's ethical rules") : t("Fits shop's rules") },
  ];
}

export const firstBlocker = (c: Check[]) => c.find((x) => !x.ok && x.id !== "origin");
