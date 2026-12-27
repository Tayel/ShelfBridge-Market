import { Shell } from "@/components/shell";
import { useStore } from "@/lib/store";
import { pricingOf } from "@/lib/pricing";
import { CtaLink, FaqList, FinalCall, PlanCards, PlanNotes, Section, ShopCalculator, Steps, Ticks, usePageMeta } from "@/components/marketing";
import { ShelfSpots } from "@/components/shelf-spots";
import { BadgeCheck, Camera, Handshake, Wallet } from "lucide-react";
import { t } from "@/i18n";

export default function ForShops() {
  usePageMeta("/for-shops");
  const p = pricingOf(useStore());
  return (
    <Shell title={t("Earn from an empty shelf in your shop")} wide>
      <section className="grid items-center gap-8 pt-4 md:grid-cols-[1.1fr_1fr] md:gap-14 md:pt-10">
        <div>
          <h1 className="font-display text-balance text-[2.6rem] font-extrabold leading-[1] tracking-[-0.02em] md:text-6xl">{t("That quiet shelf could pay you every month")}</h1>
          <p className="mt-6 max-w-lg text-lg text-muted-foreground">{t("Rent it to a local maker. You keep the full rent, choose who you work with and approve every product. You pay InRaf only while a shelf is rented.")}</p>
          <div className="mt-8 flex flex-wrap gap-3"><CtaLink href="/start?as=owner" testId="cta-list-shop">{t("List Your Shop")}</CtaLink><CtaLink href="/join?as=shop" tone="outline">{t("Talk to us first")}</CtaLink></div>
        </div>
        <img src={`${import.meta.env.BASE_URL}images/owner.png`} alt={t("Drawing of a small neighbourhood shop with wooden shelves and local products")} width={1024} height={1024} className="w-full rounded-[2.5rem]" />
      </section>

      <Section center id="spots" title={t("Which spots could you spare?")} intro={t("Tap a numbered spot in the drawing to see what it could bring in.")}><ShelfSpots /></Section>

      <Section id="income" title={t("What could your shelves bring in?")} intro={t("Start with shelves that sell little today. Set a price you would be happy with.")}><ShopCalculator /></Section>

      <Section title={t("Why shops join")}>
        <div className="grid gap-8 text-lg md:grid-cols-2"><Ticks items={[t("Income from space you already pay rent for"), t("Fresh local products without buying or risking stock"), t("Something new for regular customers to discover")]} /><Ticks items={[t("A signed agreement, a deposit if you want one, and a notice period"), t("Makers, deliveries, sales and payments in one place"), t("You support small producers near you")]} /></div>
      </Section>

      <Section title={t("From listing to first rent")}>
        <Steps items={[
          { icon: Camera, title: t("List your shelf"), text: t("Two photos, the size, your price and what you'd like to sell. It takes about ten minutes.") },
          { icon: BadgeCheck, title: t("We review your shop"), text: t("We check the business registration and photos before makers can see it.") },
          { icon: Handshake, title: t("Choose a maker"), text: t("Read who they are and what they make. Accept, decline or send a different offer.") },
          { icon: Wallet, title: t("Get paid directly"), text: t("The maker pays the rent to you. Confirm it on InRaf and the receipt is issued.") },
        ]} />
      </Section>

      <Section tint title={t("How makers are selected")} intro={t("InRaf checks accounts and reviews every agreement. The choice of maker is always yours.")}>
        <div className="grid gap-8 md:grid-cols-2"><div><h3 className="font-display mb-4 text-xl font-bold">{t("What you decide")}</h3><Ticks items={[t("Which categories you accept, and which you don't"), t("Which maker gets the shelf, on what terms"), t("Each product, before it goes on sale")]} /></div>
          <div><h3 className="font-display mb-4 text-xl font-bold">{t("What you take care of")}</h3><Ticks items={[t("Keep the shelf clean, lit and in place"), t("Take payment at your till and record each sale"), t("Pay the maker for its sales once a month"), t("Tell the maker quickly if something is damaged or missing")]} /></div></div>
      </Section>

      <Section id="fees" title={t("What it costs")} intro={t("Listing is free. A plan starts only after your first 30 days with a rental.")}><PlanCards p={p} /><PlanNotes /></Section>
      <Section title={t("Questions from shops")}><FaqList side="shop" /></Section>
      <FinalCall title={t("Start with one shelf")} text={t("List it, see who applies and decide then. If nobody rents it, you pay nothing.")}><CtaLink href="/start?as=owner">{t("List Your Shop")}</CtaLink><CtaLink href="/pricing" tone="light">{t("See pricing")}</CtaLink></FinalCall>
    </Shell>
  );
}
