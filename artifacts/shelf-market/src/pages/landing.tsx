import { useState } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { ArrowRight, FileSignature, Handshake, ShoppingBag, Store } from "lucide-react";
import { Shell } from "@/components/shell";
import { useSession, useStore } from "@/lib/store";
import { JourneyVideo } from "@/components/journey-video";
import { useMouseHover } from "@/components/product-video";
import { CountryStreet } from "@/components/country-street";
import { LittleShelf } from "@/components/little-shelf";
import { ShelfSpots } from "@/components/shelf-spots";
import { CtaLink, FaqList, FinalCall, LaunchNote, MakerCalculator, MakerPrice, PlanCards, PlanNotes, Section, Steps, usePageMeta } from "@/components/marketing";
import { businessOf } from "@/lib/data";
import { priceText } from "@/components/listing-bits";
import { freeCount, isListed } from "@/lib/units";
import { WALKIN } from "@/lib/walkin-on";
import { DemoBanner, NewBadge, ShopRow, walkInShops } from "@/components/walkin-bits";
import { pricingOf } from "@/lib/pricing";
import type { Holder, Shop } from "@/lib/types";
import { t, msg } from "@/i18n";

const base = import.meta.env.BASE_URL;

const JOURNEYS = [
  { href: "/start?as=owner", img: `${base}images/owner.png`, title: msg("I have a shop"), sub: msg("Rent out a few empty shelves."), cta: msg("Apply as store owner"), id: "owner", video: `${base}videos/inraf-shop-owner-ad.mp4` },
  { href: "/start?as=holder", img: `${base}images/holder.png`, title: msg("I make things"), sub: msg("Hold a shelf token, stock it, sell."), cta: msg("Apply to hold a token"), id: "holder", video: `${base}videos/inraf-maker-ad.mp4` },
];

export default function Landing() {
  usePageMeta("/");
  const st = useStore(); const session = useSession(); const p = pricingOf(st);
  // Real records only: sample stores and makers never appear on this page.
  const open = st.shops.filter((s) => isListed(s) && !s.seeded).map((s) => ({ s, free: freeCount(st, s) })).filter((x) => x.free > 0);
  const lisbon = open.filter((x) => /lisbo/i.test(x.s.city));
  const shops = [...lisbon, ...open.filter((x) => !lisbon.includes(x))].slice(0, 6);
  const makers = st.holders.filter((h) => !h.seeded && h.profile?.published).slice(0, 4);
  return (
    <Shell title={t("Rent shelf space in local shops")}>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
        <CountryStreet />
        <p className="mt-1 text-center text-xs text-muted-foreground">{`${t("Hover a country to meet the people behind its shelves.")} ${t("The characters are invented.")}`}</p>
      </motion.div>
      <section className="flex flex-col items-center pt-10 text-center">
        <LittleShelf className="w-40 md:w-48" />
        <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
          className="font-display mt-5 max-w-3xl text-5xl font-extrabold leading-[0.95] md:text-7xl">
          {t("A little shelf.")}<br /><span className="text-primary">{t("Anywhere.")}</span>
        </motion.h1>
        <p className="mt-5 max-w-md text-lg text-muted-foreground">{t("Neighborhood shops share space. Small makers fill it.")}</p>
      </section>
      <div className="mx-auto mt-12 grid max-w-4xl gap-6 md:grid-cols-2">
        {JOURNEYS.map((j, i) => <JourneyCard key={j.id} j={j} i={i} />)}
      </div>
      <div className="mx-auto mt-10 flex max-w-4xl flex-wrap justify-center gap-2 text-sm">
        {([["/for-shops", t("How it works for shops"), "for-shops"], ["/for-makers", t("How it works for makers"), "for-makers"], ["/scan", t("I'm shopping · scan a shelf"), "scan"], ...(!session.live || session.me?.isAdmin ? [["/admin", t("Platform admin console"), "admin"]] : [])]).map(([href, label, id]) => (
          <Link key={id} href={href!} data-testid={`link-secondary-${id}`} className="rounded-full border border-border px-4 py-2 text-muted-foreground transition hover:border-primary/40 hover:text-foreground">{label}</Link>
        ))}
      </div>

      {WALKIN && walkInShops(st).length > 0 && (
        <section className="mt-20" data-testid="block-walkin">
          <NewBadge />
          <h2 className="font-display mt-3 text-3xl font-bold md:text-4xl">{t("Walk into a shop")}</h2>
          <p className="mt-2 text-muted-foreground">{t("Shops that joined InRaf. Look around and choose a space.")}</p>
          <ShopRow st={st} />
        </section>
      )}
      {WALKIN && <div className="mt-16"><DemoBanner /></div>}

      <Section center id="how" title={t("Turn Empty Shelves Into New Opportunities.")} intro={t("Connect independent shops with creative brands. Help local makers reach new customers while shops earn more from their retail space.")}>
        <Steps items={[
          { icon: Store, title: t("A shop lists a shelf"), text: t("Photos, size, monthly rent and what the shop would like to sell on it.") },
          { icon: Handshake, title: t("A maker applies"), text: t("They compare shops and prices, check the numbers and send a request or an offer.") },
          { icon: FileSignature, title: t("Both sign one agreement"), text: t("The shop makes a written offer, InRaf reviews it and the maker accepts it.") },
          { icon: ShoppingBag, title: t("Products sell in the shop"), text: t("Shoppers pay at the till. Rent, stock and sales are recorded for both sides.") },
        ]} />
      </Section>

      <Section center id="earnings" title={t("Which spots could you spare?")} intro={t("Tap a numbered spot in the drawing to see what it could bring in.")}><ShelfSpots /></Section>

      <Section center id="maker-earnings" title={t("Will this shelf make money?")} intro={t("Use your own price and costs. If you need more sales than feels realistic, look for a cheaper shelf.")}><MakerCalculator /></Section>

      <Section center id="shelves" title={shops.length ? t("Shelves you can rent now") : t("Shops")}>
        {shops.length ? (
          <>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="list-featured-shops">{shops.map(({ s, free }) => <ShopCard key={s.id} s={s} free={free} />)}</div>
            <Link href="/explore" className="mt-6 inline-flex items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline" data-testid="link-explore-all">{t("See every shelf")} <ArrowRight className="h-4 w-4" /></Link>
          </>
        ) : <LaunchNote side="shop" />}
      </Section>
      {makers.length > 0 && (
        <Section center id="featured-makers" title={t("Makers on InRaf")}>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{makers.map((h) => <MakerCard key={h.id} h={h} />)}</div>
        </Section>
      )}

      <Section center id="pricing" tint title={t("Pay only while a shelf is rented")} intro={t("Shops pay a flat monthly plan. Makers pay a small part of the rent. No commission on sales, and nothing for shoppers.")}>
        <h3 className="font-display mb-4 text-xl font-bold">{t("Shops")}</h3>
        <PlanCards p={p} /><PlanNotes />
        <h3 className="font-display mb-4 mt-12 text-xl font-bold">{t("Makers")}</h3>
        <MakerPrice p={p} />
        <Link href="/pricing" className="mt-8 inline-flex items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline">{t("See everything each side pays and receives")} <ArrowRight className="h-4 w-4" /></Link>
      </Section>

      <Section center id="faq" title={t("Questions")}>
        <FaqList ids={["shop-cost", "maker-cost", "both-pay", "no-maker", "unsold", "money", "length"]} />
        <Link href="/faq" className="mt-6 inline-flex items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline">{t("All questions")} <ArrowRight className="h-4 w-4" /></Link>
      </Section>

      <FinalCall title={t("Be part of the first streets in Lisbon")} text={t("We're starting with a small group of shops and makers and will work closely with each one.")}>
        <CtaLink href="/start?as=owner" testId="link-final-shop">{t("List Your Shop")}</CtaLink>
        <CtaLink href={shops.length ? "/explore" : "/join?as=maker"} tone="light" testId="link-final-maker">{t("Find Your Shelf")}</CtaLink>
      </FinalCall>
    </Shell>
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

type Journey = (typeof JOURNEYS)[number];

/** One journey card: the whole card links on, and hovering it (or tapping its picture) plays that journey's ad. */
function JourneyCard({ j, i }: { j: Journey; i: number }) {
  const { hovered, bind } = useMouseHover();
  const [focused, setFocused] = useState(false);
  return (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.12, duration: 0.5 }}>
      <Link href={j.href} data-testid={`link-journey-${j.id}`} {...bind}
        onFocus={(e: React.FocusEvent<HTMLAnchorElement>) => { if (e.currentTarget.matches(":focus-visible")) setFocused(true); }}
        onBlur={() => setFocused(false)}
        className="group flex h-full flex-col items-center rounded-[2rem] border border-border p-8 transition hover:-translate-y-1 hover:shadow-[0_30px_60px_-30px_rgba(120,60,30,.35)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30">
        <JourneyVideo img={j.img} video={j.video} label={j.id} active={hovered || focused} />
        <h2 className="font-display mt-4 text-3xl font-bold">{t(j.title)}</h2>
        <p className="mt-1 text-muted-foreground">{t(j.sub)}</p>
        <span className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground transition group-hover:gap-3">
          {t(j.cta)} <ArrowRight className="h-4 w-4" />
        </span>
      </Link>
    </motion.div>
  );
}
