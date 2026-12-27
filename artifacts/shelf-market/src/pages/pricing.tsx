import { Shell } from "@/components/shell";
import { useStore } from "@/lib/store";
import { pricingOf } from "@/lib/pricing";
import { PLAN_TRIAL_DAYS } from "@/lib/plans";
import { CtaLink, FaqList, FinalCall, MakerPrice, PlanCards, PlanNotes, Section, usePageMeta } from "@/components/marketing";
import { MoneyTable } from "./landing";
import { eurShort } from "@/lib/util";
import { t } from "@/i18n";

export default function Pricing() {
  usePageMeta("/pricing");
  const p = pricingOf(useStore());
  const facts: [string, string, string][] = [
    [t("Setting up and listing"), t("Free"), t("Free")],
    [t("InRaf's charge"), t("A flat plan, by number of rentals"), t("{pct}% of the rent, at least {min}", { pct: p.feePct, min: eurShort(p.minMonthly) })],
    [t("When it's charged"), t("Monthly, from day {day} of the first rental", { day: PLAN_TRIAL_DAYS + 1 }), t("Monthly, from the start of the rental")],
    [t("Does it repeat?"), t("Yes, while at least one shelf is rented"), t("Yes, until the rental ends")],
    [t("Commission on sales to InRaf"), t("None"), t("None")],
    [t("Between shop and maker"), t("Receives the rent and any agreed share of sales"), t("Pays the rent; gets a refundable deposit back, less any agreed deductions")],
    [t("When a rental ends"), t("No bill for months without a rental"), t("Future fees are cancelled")],
    [t("Other charges"), t("None. VAT where the law requires it"), t("None. VAT where the law requires it")],
  ];
  return (
    <Shell title={t("Pricing for shops and makers")} wide>
      <section className="max-w-3xl pt-4 md:pt-10">
        <h1 className="font-display text-balance text-[2.6rem] font-extrabold leading-[1] tracking-[-0.02em] md:text-6xl">{t("You pay when a shelf is rented. Not before.")}</h1>
        <p className="mt-6 max-w-xl text-lg text-muted-foreground">{t("Two prices, one for each side. InRaf takes no cut of the rent or of your sales.")}</p>
      </section>
      <Section id="shops" title={t("Shops: a flat monthly plan")}><PlanCards p={p} /><PlanNotes /></Section>
      <Section id="makers" title={t("Makers: a small part of the rent")}><MakerPrice p={p} /></Section>
      <Section id="compare" title={t("Side by side")}>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px]" data-testid="table-pricing">
          <thead><tr>{["", t("Shop"), t("Maker")].map((h, i) => <th key={i} scope="col" className="font-display pb-3 pe-6 text-start text-lg font-bold">{h}</th>)}</tr></thead>
          <tbody>{facts.map((r) => <tr key={r[0]} className="border-t border-border align-top"><th scope="row" className="py-4 pe-6 text-start font-medium text-muted-foreground">{r[0]}</th><td className="py-4 pe-6">{r[1]}</td><td className="py-4 pe-6">{r[2]}</td></tr>)}</tbody>
        </table></div>
      </Section>
      <Section tint title={t("Where the money goes")}><MoneyTable /></Section>
      <Section title={t("Why it's priced this way")}>
        <div className="max-w-2xl space-y-4 text-lg text-muted-foreground">
          <p>{t("A commission on sales would put InRaf between the shop's till and the maker's money, and give everyone a reason to under-report. A flat plan and a share of the rent are easy to check and don't change when you sell more.")}</p>
          <p>{t("These are our launch prices. We're testing them with the first shops and makers in Lisbon. If we change them, rentals already offered keep their fee, and a shop keeps its price until it changes plan or we give notice under the Terms.")}</p>
        </div>
      </Section>
      <Section title={t("Questions about costs")}><FaqList ids={["shop-cost", "maker-cost", "both-pay", "no-maker", "extra", "money"]} /></Section>
      <FinalCall title={t("Try the numbers with your own prices")} text={t("Both calculators use the prices on this page.")}><CtaLink href="/for-shops#income">{t("Shop calculator")}</CtaLink><CtaLink href="/for-makers#calculator" tone="light">{t("Maker calculator")}</CtaLink></FinalCall>
    </Shell>
  );
}
