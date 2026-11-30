import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import {
  ArrowRight, BadgeCheck, ChevronDown, ClipboardCheck, FileSignature, Handshake, HandCoins, MapPin, Receipt, RefreshCw, Scale, ShieldCheck, Store, Sparkles,
} from "lucide-react";
import { Shell } from "@/components/shell";
import { LIVE, slotsOf, takenSlots, useSession, useStore, usd } from "@/lib/store";
import { JourneyVideo } from "@/components/journey-video";
import { useMouseHover } from "@/components/product-video";
import { CountryStreet } from "@/components/country-street";
import { LittleShelf } from "@/components/little-shelf";
import { businessOf, localApprox } from "@/lib/data";
import { priceText } from "@/components/listing-bits";
import { monthlyFee, pricingOf } from "@/lib/pricing";
import type { Shop } from "@/lib/types";

const base = import.meta.env.BASE_URL;

const JOURNEYS = [
  { href: "/start?as=owner", img: `${base}images/owner.png`, title: "I have a shop", sub: "Rent out a few empty shelves.", cta: "Apply as store owner", id: "owner", video: `${base}videos/inraf-shop-owner-ad.mp4` },
  { href: "/start?as=holder", img: `${base}images/holder.png`, title: "I make things", sub: "Hold a shelf token, stock it, sell.", cta: "Apply to hold a token", id: "holder", video: `${base}videos/inraf-maker-ad.mp4` },
];

const STEPS = [
  { icon: Store, title: "A shop lists a shelf", text: "Photos, size, monthly rent and what it accepts. It takes a few minutes and costs nothing." },
  { icon: Handshake, title: "A maker applies", text: "They pick a shelf and send a request, or offer their own terms." },
  { icon: FileSignature, title: "Offer and acceptance", text: "The shop issues a formal written offer. InRaf reviews it. The maker accepts it." },
  { icon: RefreshCw, title: "Sell, record, renew", text: "Rent, stock and sales are recorded for both sides. Renew in a click when it works." },
];

const TRUST = [
  { icon: HandCoins, title: "InRaf never holds your money", text: "Rent goes straight to the shop and shoppers pay at the till. InRaf records each payment and both sides confirm it." },
  { icon: FileSignature, title: "A real written agreement", text: "Every rental is a formal offer and acceptance, with the exact text fingerprinted so nobody can change it afterwards." },
  { icon: BadgeCheck, title: "Shops are reviewed", text: "InRaf checks each shop and each agreement before it can go live." },
  { icon: Receipt, title: "Deposits on record", text: "Deposits, receipts and any deductions are itemised and visible to both sides." },
  { icon: Scale, title: "Disputes have a paper trail", text: "Deliveries, stock counts, incidents and messages about them are kept, so a disagreement starts from facts." },
  { icon: ShieldCheck, title: "Your data, your rights", text: "You can ask for a copy of your data or for it to be deleted at any time." },
];

export default function Landing() {
  const session = useSession();
  return (
    <Shell title="A little space. More possibility.">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
        <CountryStreet />
        <p className="mt-1 text-center text-xs text-muted-foreground">Hover a country to meet the people behind its shelves.</p>
      </motion.div>
      <section className="flex flex-col items-center pt-10 text-center">
        <LittleShelf className="w-40 md:w-48" />
        <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
          className="font-display mt-5 max-w-3xl text-5xl font-extrabold leading-[0.95] md:text-7xl">
          A little shelf.<br /><span className="text-primary">Anywhere.</span>
        </motion.h1>
        <p className="mt-5 max-w-md text-lg text-muted-foreground">Neighborhood shops share space. Small makers fill it.</p>
      </section>
      <div className="mx-auto mt-12 grid max-w-4xl gap-6 md:grid-cols-2">
        {JOURNEYS.map((j, i) => <JourneyCard key={j.id} j={j} i={i} />)}
      </div>
      <div className="mx-auto mt-10 flex max-w-4xl flex-wrap justify-center gap-2 text-sm">
        {[["/scan", "I'm shopping · scan a shelf", "scan"], ...(!LIVE || session.me?.isAdmin ? [["/admin", "Platform admin console", "admin"]] : []), ["/guide", LIVE ? "How InRaf works" : "How this demo works", "guide"]].map(([href, label, id]) => (
          <Link key={id} href={href} data-testid={`link-secondary-${id}`} className="rounded-full border border-border px-4 py-2 text-muted-foreground transition hover:border-primary/40 hover:text-foreground">{label}</Link>
        ))}
      </div>
      <p className="mx-auto mt-4 max-w-xl text-center text-xs text-muted-foreground">{LIVE ? "Open to shops and makers in Egypt, Portugal, Hungary, Türkiye and the UAE. Stores are reviewed by InRaf before they appear. Rent is paid directly to stores and shoppers pay at the till; InRaf records every payment but never holds money." : "Demo across Egypt, Portugal, Hungary, Türkiye and the UAE. Contracts, payments and settlements are simulated in this browser only."}</p>

      {/* Below the original homepage: how it works, open shelves, pricing, trust, the Lisbon pilot and questions. */}
      <MoreAboutInRaf />
    </Shell>
  );
}

function MoreAboutInRaf() {
  const st = useStore();
  const p = pricingOf(st);
  // Only real, approved shops: sample stores never appear here.
  const open = st.shops.filter((s) => s.status === "approved" && !s.seeded).map((s) => ({ s, free: slotsOf(s) - takenSlots(st, s.id).size })).filter((x) => x.free > 0);
  const lisbon = open.filter((x) => /lisbo/i.test(x.s.city));
  const featured = [...lisbon, ...open.filter((x) => !lisbon.includes(x))].slice(0, 6);
  const eur = (n: number) => localApprox(n, "PT");
  return (
    <>
      <Section id="how" eyebrow="How it works" title="From empty shelf to signed rental">
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="list-steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-[1.75rem] border border-border p-5">
              <div className="flex items-center gap-3"><span className="font-display text-3xl font-extrabold text-primary/30">{i + 1}</span><s.icon className="h-5 w-5 text-primary" /></div>
              <p className="font-display mt-3 text-lg font-bold">{s.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="shelves" eyebrow="Open now" title={featured.length ? "Shelves you can rent today" : "Be one of the first shops"}>
        {featured.length > 0 ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="list-featured-shops">
              {featured.map(({ s, free }) => <ShopCard key={s.id} s={s} free={free} />)}
            </div>
            <div className="mt-5 text-center"><Link href="/explore" className="inline-flex items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline" data-testid="link-explore-all">See every shelf <ArrowRight className="h-4 w-4" /></Link></div>
          </>
        ) : (
          <div className="rounded-[2rem] border border-dashed border-primary/40 bg-primary/5 p-8 text-center" data-testid="card-founding-shops">
            <Sparkles className="mx-auto h-7 w-7 text-primary" />
            <p className="font-display mt-3 text-2xl font-bold">We're signing our founding shops in Lisbon</p>
            <p className="mx-auto mt-2 max-w-xl text-muted-foreground">If you run an independent shop with a little space to spare, list it free and be among the first places makers can rent in the city.</p>
            <Link href="/start?as=owner" className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground" data-testid="link-founding-list">List my shelf free <ArrowRight className="h-4 w-4" /></Link>
          </div>
        )}
      </Section>

      <Section id="pricing" eyebrow="Pricing" title="Simple, and only when it works">
        <div className="grid gap-4 md:grid-cols-3" data-testid="section-pricing">
          <PriceCard who="Shops" price="Free" lines={["List as many shelves as you like", "Keep 100% of the rent", "Approve every product before it goes on sale"]} />
          <PriceCard who="Makers, browsing" price="Free" lines={["Browse shops and shelves", "Send requests and offers", "Pay nothing until a rental is signed"]} />
          <PriceCard who="Makers, renting" highlight price={p.firstContractFree ? "First rental free" : `${p.feePct}% of rent`}
            lines={[
              p.firstContractFree ? `Then ${p.feePct}% of the monthly rent, paid to InRaf` : "Paid to InRaf each month of the rental",
              `Minimum ${usd(p.minMonthly)} a month${eur(p.minMonthly) ? ` (${eur(p.minMonthly)})` : ""}`,
              "Shown in the offer before you accept",
            ]} />
        </div>
        <p className="mx-auto mt-5 max-w-2xl text-center text-sm text-muted-foreground" data-testid="text-pricing-example">
          Example: a shelf at {usd(80)} a month{eur(80) ? ` (${eur(80)})` : ""} costs the maker {usd(80)} in rent, paid directly to the shop, plus {usd(monthlyFee(80, p.feePct, p.minMonthly))} a month to InRaf{p.firstContractFree ? ", from their second rental" : ""}. Shoppers pay nothing extra, and InRaf takes no commission on sales.
        </p>
      </Section>

      <Section id="trust" eyebrow="Trust and protection" title="Built so both sides can rely on it">
        <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {TRUST.map((t) => (
            <div key={t.title} className="flex gap-3">
              <t.icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" strokeWidth={1.75} />
              <div><p className="font-semibold">{t.title}</p><p className="text-sm text-muted-foreground">{t.text}</p></div>
            </div>
          ))}
        </div>
      </Section>

      <Section id="lisbon" eyebrow="Where we start" title="The Lisbon pilot">
        <div className="mx-auto max-w-2xl space-y-3 text-center text-muted-foreground" data-testid="text-lisbon-pilot">
          <p><MapPin className="mr-1 inline h-4 w-4 text-primary" />Lisbon is our first city. We're onboarding a small group of founding shops and makers there, learning with them and improving InRaf every week.</p>
          <p>Shops and makers in Egypt, Hungary, Türkiye and the UAE can join too. Questions about the pilot? <Link href="/support" className="font-semibold text-primary underline">Ask us</Link>.</p>
        </div>
      </Section>

      <Section id="faq" eyebrow="Questions" title="Good to know">
        <div className="mx-auto max-w-3xl divide-y divide-border rounded-[1.75rem] border border-border" data-testid="list-faq">
          {faqs(p).map(([q, a]) => <Faq key={q} q={q}>{a}</Faq>)}
        </div>
      </Section>
    </>
  );
}

function faqs(p: ReturnType<typeof pricingOf>): [string, ReactNode][] {
  return [
    ["What does it cost a shop?", "Nothing. Listing shelves is free, and the shop keeps all the rent. InRaf charges shops no fee and takes no commission on sales."],
    ["What does it cost a maker?", `Browsing and sending requests is free. When a rental is signed, the maker pays the shop's rent directly to the shop, plus InRaf's service fee of ${p.feePct}% of the monthly rent (at least ${usd(p.minMonthly)} a month).${p.firstContractFree ? " Each maker's first rental on InRaf has no fee." : ""} The exact fee is in the offer before you accept.`],
    ["Does InRaf handle the money?", "No. Rent and deposits are paid directly to the shop, and shoppers pay at the shop's till. InRaf records each payment so both sides see the same figures. Only InRaf's own service fee is paid to InRaf."],
    ["Who decides what goes on the shelf?", "The shop. Every product has to be approved by the shop owner before it goes on sale, and each listing states which categories it accepts."],
    ["How long is a rental?", "The shop sets a minimum term, often a few months. Either side can end early with written notice, as the agreement sets out, and a working rental can be renewed in a click."],
    ["Is the shelf token a cryptocurrency or an investment?", "No. It's simply InRaf's record of your right to use a shelf under your agreement. It isn't money, crypto or an investment and can't be traded."],
    ["What if something goes wrong?", "Deliveries, stock counts, incidents and payments are recorded for both sides. Problems are raised through InRaf, with evidence, and the agreement sets out how disputes are settled."],
  ];
}

function Section({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="mt-20 scroll-mt-24" data-testid={`section-${id}`}>
      <p className="text-center text-xs font-semibold uppercase tracking-[0.18em] text-primary">{eyebrow}</p>
      <h2 className="font-display mx-auto mt-2 max-w-2xl text-center text-3xl font-bold md:text-4xl">{title}</h2>
      <div className="mt-8">{children}</div>
    </section>
  );
}

function PriceCard({ who, price, lines, highlight }: { who: string; price: string; lines: string[]; highlight?: boolean }) {
  return (
    <div className={`rounded-[1.75rem] border p-6 ${highlight ? "border-primary/50 bg-primary/5" : "border-border"}`}>
      <p className="text-sm font-semibold text-muted-foreground">{who}</p>
      <p className="font-display mt-1 text-3xl font-extrabold">{price}</p>
      <ul className="mt-4 space-y-2 text-sm">{lines.map((l) => <li key={l} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{l}</li>)}</ul>
    </div>
  );
}

function ShopCard({ s, free }: { s: Shop; free: number }) {
  const B = businessOf(s.business);
  const photo = s.photos.find((x) => x.kind === "front") ?? s.photos[0];
  return (
    <Link href={`/explore/${s.id}`} className="group overflow-hidden rounded-[1.75rem] border border-border transition hover:-translate-y-0.5 hover:shadow-[0_24px_50px_-30px_rgba(120,60,30,.4)]" data-testid={`card-featured-${s.id}`}>
      <div className="aspect-[4/3] bg-muted">{photo ? <img src={photo.url} alt={`${s.name}, ${s.city}`} className="h-full w-full object-cover" loading="lazy" /> : <div className="grid h-full place-items-center"><B.icon className="h-10 w-10 text-muted-foreground" /></div>}</div>
      <div className="p-4">
        <p className="text-xs text-muted-foreground">{B.label} · {s.city}</p>
        <p className="font-display text-lg font-bold">{s.name}</p>
        <p className="mt-1 text-sm">{priceText(s)} · <span className="text-primary">{free} shelf{free === 1 ? "" : "s"} free</span></p>
      </div>
    </Link>
  );
}

function Faq({ q, children }: { q: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-semibold" data-testid={`button-faq-${q.slice(0, 16).replace(/\W+/g, "-").toLowerCase()}`}>
        {q}<ChevronDown className={`h-4 w-4 shrink-0 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <p className="px-5 pb-4 text-sm text-muted-foreground">{children}</p>}
    </div>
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
        <h2 className="font-display mt-4 text-3xl font-bold">{j.title}</h2>
        <p className="mt-1 text-muted-foreground">{j.sub}</p>
        <span className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground transition group-hover:gap-3">
          {j.cta} <ArrowRight className="h-4 w-4" />
        </span>
      </Link>
    </motion.div>
  );
}
