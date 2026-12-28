import { isListed } from "@/lib/units";
import { Shell } from "@/components/shell";
import { useStore } from "@/lib/store";
import { pricingOf } from "@/lib/pricing";
import { CtaLink, FaqList, FinalCall, MakerCalculator, MakerPrice, Section, Steps, Ticks, usePageMeta } from "@/components/marketing";
import { FilmCard } from "@/components/holder-discovery";
import { ChartColumn, Handshake, PackageCheck, Search } from "lucide-react";
import { t } from "@/i18n";

export default function ForMakers() {
  usePageMeta("/for-makers");
  const st = useStore(); const p = pricingOf(st);
  const find = st.shops.some((s) => isListed(s) && !s.seeded) || !import.meta.env.VITE_BACKEND || import.meta.env.VITE_BACKEND !== "api" ? "/explore" : "/join?as=maker";
  return (
    <Shell title={t("Sell your products in local shops")} wide>
      <section className="grid items-center gap-8 pt-4 md:grid-cols-[1.1fr_1fr] md:gap-14 md:pt-10">
        <div>
          <h1 className="font-display text-balance text-[2.6rem] font-extrabold leading-[1] tracking-[-0.02em] md:text-6xl">{t("Your products on a shelf in a real shop")}</h1>
          <p className="mt-6 max-w-lg text-lg text-muted-foreground">{t("Rent one shelf in an independent shop instead of opening your own. Know what it costs, and what you need to sell, before you sign.")}</p>
          <div className="mt-8 flex flex-wrap gap-3"><CtaLink href="/start?as=holder" testId="cta-find-shelf">{t("Find Your Shelf")}</CtaLink><CtaLink href="#calculator" tone="outline">{t("Check the numbers")}</CtaLink></div>
        </div>
        <img src={`${import.meta.env.BASE_URL}images/holder.png`} alt={t("Drawing of a wooden shelf with soap, honey and ceramic cups")} width={1024} height={1024} className="w-full rounded-[2.5rem]" />
      </section>

      <div className="mt-14 grid gap-5 md:grid-cols-2" data-testid="maker-films">
        <FilmCard product="flying" kicker={t("Airport · local makers")} />
        <FilmCard product="expiring" kicker={t("Neighbourhood grocery · near-date stock")} />
      </div>

      <Section title={t("How it works for makers")}>
        <Steps items={[
          { icon: Search, title: t("Find shops that fit"), text: t("Filter by area, type of shop, product and rent. Look at photos and how busy the shop is.") },
          { icon: Handshake, title: t("Apply for a shelf"), text: t("Accept the listed price or suggest your own. The shop replies on InRaf.") },
          { icon: PackageCheck, title: t("Sign and deliver"), text: t("Read the offer, accept it and bring your products. The shop approves each one.") },
          { icon: ChartColumn, title: t("Follow what sells"), text: t("See each sale and what's left in stock. Restock, renew or move on.") },
        ]} />
      </Section>

      <Section id="calculator" title={t("Will this shelf make money?")} intro={t("Use your own price and costs. If you need more sales than feels realistic, look for a cheaper shelf.")}><MakerCalculator /></Section>

      <Section id="fees" tint title={t("What it costs")} intro={t("The rent goes to the shop. InRaf adds a small fee while the rental runs, and takes nothing from your sales.")}><MakerPrice p={p} /></Section>

      <Section title={t("Run several shops from one account")}>
        <div className="grid gap-8 text-lg md:grid-cols-2"><Ticks items={[t("Every shelf, product and delivery in one place"), t("Sales, rent, fees and profit for each shop"), t("Low-stock and expiry alerts")]} /><Ticks items={[t("Ask the shop to restock, move or photograph your products"), t("Renew a shelf that works or give notice on one that doesn't"), t("Download your records for your accountant")]} /></div>
      </Section>
      <Section title={t("Questions from makers")}><FaqList side="maker" /></Section>
      <FinalCall title={t("One shelf is enough to find out")} text={t("Pick a shop your customers already visit and test your best products there.")}><CtaLink href={find}>{t("Find Your Shelf")}</CtaLink><CtaLink href="/pricing" tone="light">{t("See pricing")}</CtaLink></FinalCall>
    </Shell>
  );
}
