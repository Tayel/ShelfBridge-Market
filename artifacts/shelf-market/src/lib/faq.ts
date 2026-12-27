/** Questions shops and makers ask, answered once and shown on the homepage, the landing pages, Pricing and FAQ. */
import type { PlatformPricing } from "./types";
import { PLANS, PLAN_TRIAL_DAYS, planPrice } from "./plans";
import { eurShort } from "./util";
import { t } from "../i18n/core";

export type FaqSide = "shop" | "maker" | "both";
export interface FaqItem { id: string; side: FaqSide; q: string; a: string }

export function faqItems(p: PlatformPricing): FaqItem[] {
  const vars = {
    pct: p.feePct, min: eurShort(p.minMonthly), days: PLAN_TRIAL_DAYS,
    starter: eurShort(planPrice(p, "starter")), growth: eurShort(planPrice(p, "growth")), pro: eurShort(planPrice(p, "professional")),
    s: PLANS.starter.maxRentals!, g: PLANS.growth.maxRentals!,
  };
  return [
    { id: "shop-cost", side: "shop", q: t("What does it cost a shop?"), a: t("Nothing until a maker is renting one of your shelves. After your first {days} days with a rental you pay a flat monthly plan: {starter} for up to {s} rentals at once, {growth} for up to {g}, {pro} for more. In a month with no rental, there is no bill.", vars) },
    { id: "maker-cost", side: "maker", q: t("What does it cost a maker?"), a: t("Creating a profile, browsing and applying are free. Once a rental is signed you pay the rent to the shop, and InRaf a placement fee of {pct}% of that rent, at least {min} a month, for as long as the rental runs. The offer shows the exact amount before you accept.", vars) },
    { id: "both-pay", side: "both", q: t("Why do both sides pay InRaf?"), a: t("Each side pays for something different. The shop pays for the tools that run its shelves: agreements, stock, sales records and reports. The maker pays for the placement: being found, checked and given a written agreement. InRaf takes nothing from rent or from sales.") },
    { id: "no-maker", side: "shop", q: t("What if no maker rents my shelf?"), a: t("Then you pay nothing. We can't promise you a tenant or an income, and nobody honestly can. Your price, photos and location matter most, and we'll help you with the listing.") },
    { id: "who-decides", side: "shop", q: t("Who decides what goes on the shelf?"), a: t("You do. You choose which maker to accept and approve every product before it goes on sale. You can also set categories you don't allow.") },
    { id: "sell", side: "maker", q: t("How do I get paid for what I sell?"), a: t("Shoppers pay at the shop's till. The shop records each sale on InRaf and pays you directly once a month, less any share of sales you both agreed. You see every sale and every payment in your account.") },
    { id: "unsold", side: "maker", q: t("What happens to unsold products?"), a: t("They stay yours. You can swap them, mark them down or take them back at any time, and you collect what is left when the rental ends.") },
    { id: "money", side: "both", q: t("Does InRaf hold my money?"), a: t("No. Rent and deposits go directly from the maker to the shop, and sales money from the shop to the maker. InRaf records each payment and both sides confirm it. Only InRaf's own fees are paid to InRaf.") },
    { id: "length", side: "both", q: t("How long is a rental, and how does it end?"), a: t("The shop sets a minimum, usually a few months. It ends on the agreed date unless you both renew. Either side can end it early with written notice. When it ends, the maker collects the stock, the deposit is settled and InRaf's future fees are cancelled.") },
    { id: "damage", side: "both", q: t("What if something is damaged, lost or stolen?"), a: t("Deliveries and stock counts are recorded, so both sides start from the same facts. The agreement says who is responsible in each case. InRaf doesn't provide insurance, so check that yours covers products on display.") },
    { id: "extra", side: "both", q: t("Are there any other charges?"), a: t("No setup fee, no listing fee, no commission on sales and nothing for shoppers to pay. Any deposit is agreed between the shop and the maker, and goes back to the maker under the agreement. Prices are in euros; VAT is added where the law requires it.") },
    { id: "where", side: "both", q: t("Where is InRaf open?"), a: t("We are starting in Lisbon, with a small group of independent shops and makers. We'll open other cities once it works well here.") },
  ];
}
