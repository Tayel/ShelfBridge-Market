import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { Shell } from "@/components/shell";
import { slotsOf, takenSlots, useSession, useStore } from "@/lib/store";
import { JourneyVideo } from "@/components/journey-video";
import { useMouseHover } from "@/components/product-video";
import { CountryStreet } from "@/components/country-street";
import { CtaLink, FaqList, FinalCall, LaunchNote, MakerCalculator, MakerPrice, PlanCards, PlanNotes, Section, ShopCalculator, Steps, Ticks, usePageMeta } from "@/components/marketing";
import { businessOf } from "@/lib/data";
import { priceText } from "@/components/listing-bits";
import { pricingOf } from "@/lib/pricing";
import type { Holder, Shop } from "@/lib/types";
import { t } from "@/i18n";

const base = import.meta.env.BASE_URL;

export default function Landing() {
  usePageMeta("/");
  const st = useStore(); const session = useSession(); const p = pricingOf(st);
  // Real records only: sample stores and makers never appear on this page.
  const open = st.shops.filter((s) => s.status === "approved" && !s.seeded).map((s) => ({ s, free: slotsOf(s) - takenSlots(st, s.id).size })).filter((x) => x.free > 0);
  const lisbon = open.filter((x) => /lisbo/i.test(x.s.city));
  const shops = [...lisbon, ...open.filter((x) => !lisbon.includes(x))].slice(0, 6);
  const makers = st.holders.filter((h) => !h.seeded && h.profile?.published).slice(0, 4);
  return (
    <Shell title={t("Rent shelf space in local shops")} wide>
      <section className="grid items-center gap-8 pt-4 md:grid-cols-[1.05fr_1fr] md:gap-12 md:pt-10" data-testid="section-hero">
        <div>
          <h1 className="font-display text-balance text-[2.75rem] font-extrabold leading-[0.98] tracking-[-0.02em] md:text-7xl">{t("Turn Empty Shelves Into New Opportunities.")}</h1>
          <p className="mt-6 max-w-lg text-pretty text-lg text-muted-foreground md:text-xl">{t("Connect independent shops with creative brands. Help local makers reach new customers while shops earn more from their retail space.")}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <CtaLink href="/for-shops" testId="link-journey-owner">{t("I'm a Shop Owner")}</CtaLink>
            <CtaLink href="/for-makers" tone="outline" testId="link-journey-holder">{t("I'm a Maker")}</CtaLink>
          </div>
          <p className="mt-6 text-sm text-muted-foreground">{t("Launching in Lisbon. Free to list, free to apply.")}</p>
        </div>
        <div><CountryStreet /><p className="mt-3 text-center text-sm text-muted-foreground">{t("Point at a country to watch a short animated story. The characters are invented.")}</p></div>
      </section>

      <Section id="how" title={t("How InRaf works")} intro={t("Many shops have a shelf that sells little. Many makers can't afford a shop. A shelf rental helps both, if the terms are clear.")}>
        <Steps items={[
          { title: t("A shop lists a shelf"), text: t("Photos, size, monthly rent and what the shop would like to sell on it.") },
          { title: t("A maker applies"), text: t("They compare shops and prices, check the numbers and send a request or an offer.") },
          { title: t("Both sign one agreement"), text: t("The shop makes a written offer, InRaf reviews it and the maker accepts it.") },
          { title: t("Products sell in the shop"), text: t("Shoppers pay at the till. Rent, stock and sales are recorded for both sides.") },
        ]} />
      </Section>

      <Side id="shops" img={`${base}images/owner.png`} video={`${base}videos/inraf-shop-owner-ad.mp4`} label="owner" title={t("For shops: earn from space you already pay for")}
        items={[t("Extra monthly income from a shelf that sells little today"), t("New local products, without buying stock"), t("A reason for customers to come back and look again"), t("You choose the maker and approve every product"), t("Rent, stock and sales in one place, with reports")]}
        cta={t("How it works for shops")} href="/for-shops" />
      <Side id="makers" flip img={`${base}images/holder.png`} video={`${base}videos/inraf-maker-ad.mp4`} label="holder" title={t("For makers: a place in a real shop, without opening one")}
        items={[t("Put your products where people can pick them up"), t("Compare shops by area, customers and price"), t("See what you need to sell before you commit"), t("Manage several shops from one account"), t("Build lasting relationships with shop owners")]}
        cta={t("How it works for makers")} href="/for-makers" />

      <Section id="marketplace" tint title={t("Who does what, and where the money goes")} intro={t("InRaf isn't in the middle of your money. Rent and sales are paid directly between the shop and the maker.")}>
        <MoneyTable />
      </Section>

      <Section id="earnings" title={t("Check that it pays, for both sides")} intro={t("Change the numbers to match your shop or your product. These are estimates, not promises.")}>
        <div className="space-y-12">
          <div><h3 className="font-display mb-4 text-2xl font-bold">{t("If you have a shop")}</h3><ShopCalculator /></div>
          <div><h3 className="font-display mb-4 text-2xl font-bold">{t("If you make products")}</h3><MakerCalculator /></div>
        </div>
      </Section>

      <Section id="shelves" title={shops.length ? t("Shelves you can rent now") : t("Shops")}>
        {shops.length ? (
          <>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="list-featured-shops">{shops.map(({ s, free }) => <ShopCard key={s.id} s={s} free={free} />)}</div>
            <Link href="/explore" className="mt-6 inline-flex items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline" data-testid="link-explore-all">{t("See every shelf")} <ArrowRight className="h-4 w-4" /></Link>
          </>
        ) : <LaunchNote side="shop" />}
      </Section>
      {makers.length > 0 && (
        <Section id="featured-makers" title={t("Makers on InRaf")}>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{makers.map((h) => <MakerCard key={h.id} h={h} />)}</div>
        </Section>
      )}

      <Section id="pricing" tint title={t("Pay only while a shelf is rented")} intro={t("Shops pay a flat monthly plan. Makers pay a small part of the rent. No commission on sales, and nothing for shoppers.")}>
        <h3 className="font-display mb-4 text-xl font-bold">{t("Shops")}</h3>
        <PlanCards p={p} /><PlanNotes />
        <h3 className="font-display mb-4 mt-12 text-xl font-bold">{t("Makers")}</h3>
        <MakerPrice p={p} />
        <Link href="/pricing" className="mt-8 inline-flex items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline">{t("See everything each side pays and receives")} <ArrowRight className="h-4 w-4" /></Link>
      </Section>

      <Section id="faq" title={t("Questions")}>
        <FaqList ids={["shop-cost", "maker-cost", "both-pay", "no-maker", "unsold", "money", "length"]} />
        <Link href="/faq" className="mt-6 inline-flex items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline">{t("All questions")} <ArrowRight className="h-4 w-4" /></Link>
      </Section>

      <FinalCall title={t("Be part of the first streets in Lisbon")} text={t("We're starting with a small group of shops and makers and will work closely with each one.")}>
        <CtaLink href="/start?as=owner" testId="link-final-shop">{t("List Your Shop")}</CtaLink>
        <CtaLink href={shops.length ? "/explore" : "/join?as=maker"} tone="light" testId="link-final-maker">{t("Find Your Shelf")}</CtaLink>
      </FinalCall>
      {(!session.live || session.me?.isAdmin) && <p className="mt-8 text-center text-sm"><Link href="/admin" className="text-muted-foreground underline" data-testid="link-secondary-admin">{t("Platform admin console")}</Link></p>}
    </Shell>
  );
}

function Side({ id, img, video, label, title, items, cta, href, flip }: { id: string; img: string; video: string; label: string; title: string; items: string[]; cta: string; href: string; flip?: boolean }) {
  const { hovered, bind } = useMouseHover();
  return (
    <section id={id} className="mt-20 grid items-center gap-8 md:mt-28 md:grid-cols-2 md:gap-16" data-testid={`section-${id}`}>
      <div {...bind} className={`flex justify-center rounded-[2.5rem] p-6 ${flip ? "md:order-2" : ""}`}><JourneyVideo img={img} video={video} label={label} active={hovered} /></div>
      <div>
        <h2 className="font-display text-balance text-3xl font-bold leading-[1.08] md:text-[2.75rem]">{title}</h2>
        <div className="mt-6 text-lg"><Ticks items={items} /></div>
        <Link href={href} className="mt-7 inline-flex items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline">{cta} <ArrowRight className="h-4 w-4" /></Link>
      </div>
    </section>
  );
}

/** What each side gives, receives and pays: used here and on Pricing. */
export function MoneyTable() {
  const rows: [string, string, string, string][] = [
    [t("Shop"), t("A shelf, daily care and the till"), t("The full rent, and any share of sales agreed with the maker"), t("Its InRaf plan, monthly, while a shelf is rented")],
    [t("Maker"), t("Products, prices and restocking"), t("The money from its sales, paid by the shop each month"), t("Rent to the shop, and the placement fee to InRaf, monthly")],
    [t("Shopper"), t("—"), t("Local products they can see and touch"), t("The price on the label, at the shop's till")],
    ["InRaf", t("Listings, checks, agreements and records"), t("The shop plan and the placement fee"), t("The cost of running the service")],
  ];
  const heads = [t("Who"), t("Brings"), t("Receives"), t("Pays")];
  return (
    <div className="overflow-x-auto" data-testid="table-money">
      <table className="w-full min-w-[640px] text-start">
        <thead><tr>{heads.map((h) => <th key={h} scope="col" className="pb-3 pe-6 text-start text-sm font-semibold text-muted-foreground">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r[0]} className="border-t border-foreground/15 align-top"><th scope="row" className="font-display py-4 pe-6 text-start text-lg font-bold">{r[0]}</th>{r.slice(1).map((c, i) => <td key={i} className="py-4 pe-6">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function ShopCard({ s, free }: { s: Shop; free: number }) {
  const B = businessOf(s.business);
  const photo = s.photos.find((x) => x.kind === "front") ?? s.photos[0];
  return (
    <Link href={`/explore/${s.id}`} className="group overflow-hidden rounded-[1.75rem] border border-border transition hover:-translate-y-0.5" data-testid={`card-featured-${s.id}`}>
      <div className="aspect-[4/3] bg-muted">{photo ? <img src={photo.url} alt={`${s.name}, ${s.city}`} className="h-full w-full object-cover" loading="lazy" /> : <div className="grid h-full place-items-center"><B.icon className="h-10 w-10 text-muted-foreground" /></div>}</div>
      <div className="p-5">
        <p className="text-sm text-muted-foreground">{t(B.label)} · {s.city}</p>
        <h3 className="font-display text-xl font-bold">{s.name}</h3>
        <p className="mt-1">{priceText(s)} · <span className="text-primary">{t("{count} shelf free", { count: free }, "{count} shelves free")}</span></p>
      </div>
    </Link>
  );
}
function MakerCard({ h }: { h: Holder }) {
  const m = h.profile!;
  return (
    <Link href={`/makers/${h.id}`} className="rounded-[1.75rem] border border-border p-5 transition hover:-translate-y-0.5" data-testid={`card-maker-${h.id}`}>
      {m.logo && <img src={m.logo} alt="" className="h-14 w-14 rounded-2xl object-cover" loading="lazy" />}
      <h3 className="font-display mt-3 text-lg font-bold">{m.brand}</h3><p className="text-sm text-muted-foreground">{m.tagline}</p>
    </Link>
  );
}
