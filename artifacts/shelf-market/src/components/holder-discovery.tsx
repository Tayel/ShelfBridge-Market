import { useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, CalendarClock, Check, Clock, Package, Play, Plane, Recycle, Shirt, ShoppingBag, Store, Volume2, type LucideIcon } from "lucide-react";
import { Player } from "@/components/product-video";
import { LoopVideo } from "@/components/loop-video";
import { PRODUCT_JOURNEY, type ProductId } from "@/lib/data";
import { OPPORTUNITIES, freeShelves, geography, storesFor, type OpportunityId } from "@/lib/opportunities";
import { useStore } from "@/lib/store";
import { NewBadge, ShopRow, groupName, walkInShops } from "@/components/walkin-bits";
import { clearChosen, readChosen } from "@/lib/chosen";
import { groupsOf } from "@/lib/walkin-shop";
import { freeSlots, heldSlots, isListed } from "@/lib/units";
import { rentOf } from "@/lib/ops";
import { placeOf } from "@/lib/opportunities";
import { eurShort } from "@/lib/util";
import { WALKIN } from "@/lib/walkin-on";
import { t, msg } from "@/i18n";

const ICON: Record<OpportunityId, LucideIcon> = { airport: Plane, mall: ShoppingBag, independent: Store, fashion: Shirt, outlet: Recycle, "expiring-rentals": CalendarClock };
const SHORT: Record<OpportunityId, string> = { airport: msg("Airport duty-free"), mall: msg("Shopping malls"), independent: msg("Local boutiques"), fashion: msg("Fashion space"), outlet: msg("Outlet & near-date"), "expiring-rentals": msg("Freeing up soon") };
const JOURNEY = [msg("Choose channel"), msg("Select product"), msg("Verify & apply"), msg("Go live")];
const ROADMAP = [
  { t: msg("Request & formal offer"), d: msg("You send a request or your own terms; the store owner replies with a formal rental offer addressed to you.") },
  { t: msg("InRaf review & acceptance"), d: msg("InRaf reviews it, you accept it by signing, and you both get a written confirmation.") },
  { t: msg("Shelf live"), d: msg("You get your shelf ID and QR code, stock it and start selling.") },
];

/**
 * "Apply to hold a retail token": the start of the token holder journey, laid out as one organised screen — a
 * four-step journey bar, InRaf's two product films side by side (looping silently, with sound on request), and three
 * steps: pick a retail channel, pick a product type, then see the roadmap and start. Counts come from real stores.
 */
export function HolderDiscovery() {
  const st = useStore();
  const [, go] = useLocation();
  const [channel, setChannel] = useState<OpportunityId>("airport");
  const [type, setType] = useState<"standard" | "near-expiry">("standard");
  const at = 2; // a channel and a product type are always picked, so "Verify & apply" is next

  // The space picked in a shop's walk-in or list, while it is still free.
  const [chosen, setChosen] = useState(() => (WALKIN ? readChosen() : null));
  const shop = chosen ? st.shops.find((x) => x.id === chosen.shopId && isListed(x) && freeSlots(st, x).includes(chosen.slot)) : undefined;
  const group = shop?.spaces ? groupsOf(placeOf(shop), shop.spaces, heldSlots(st, shop.id)).find((g) => g.slots.includes(chosen!.slot)) : undefined;

  const start = () => (shop ? go(`/explore/${shop.id}?from=maker&apply=1`) : go(`/opportunities/${channel}${type === "near-expiry" ? "?type=near-expiry" : ""}`));

  return (
    <section className="mt-4" data-testid="holder-discovery">
      {/* Journey bar */}
      <ol className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm" aria-label={t("Your journey")} data-testid="holder-journey">
        {JOURNEY.map((s, i) => (
          <li key={s} className="flex items-center gap-3">
            <span className={`inline-flex items-center gap-2 font-semibold ${i <= at ? "text-foreground" : "text-muted-foreground"}`}>
              <span className={`grid h-6 w-6 place-items-center rounded-full text-xs ${i < at ? "bg-primary text-primary-foreground" : i === at ? "border-2 border-primary text-primary" : "border border-border"}`}>{i < at ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>
              {t(s)}
            </span>
            {i < JOURNEY.length - 1 && <span className={`hidden h-0.5 w-10 rounded sm:block ${i < at ? "bg-primary" : "bg-border"}`} />}
          </li>
        ))}
      </ol>

      <div className="mx-auto mt-10 max-w-3xl text-center">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05] md:text-6xl">{t("Apply to hold a retail token")}</h1>
        <p className="mt-4 text-lg text-muted-foreground">{t("Rent a real shelf in an airport, a mall or a boutique from verified store owners. Pick a channel and a product type, check the shelf, agree the terms and go live.")}</p>
      </div>

      {/* The two product films, side by side */}
      <div className={`mx-auto mt-10 max-w-6xl gap-5 md:grid md:grid-cols-2 ${WALKIN ? "-mx-4 flex snap-x snap-mandatory overflow-x-auto px-4 pb-4 md:mx-auto md:overflow-visible md:px-0 md:pb-0 [&>*]:w-[84%] [&>*]:shrink-0 [&>*]:snap-center md:[&>*]:w-auto" : "grid"}`} data-testid="holder-videos">
        <FilmCard product="flying" kicker={t("Airport · local makers")} />
        <FilmCard product="expiring" kicker={t("Neighbourhood grocery · near-date stock")} />
      </div>

      {WALKIN && (
        <div className="mx-auto mt-14 max-w-6xl" data-testid="choose-inside">
          <NewBadge />
          <h2 className="font-display mt-3 text-3xl font-bold md:text-4xl">{t("Choose your shelf inside the shop")}</h2>
          {walkInShops(st).length
            ? <><p className="mt-2 text-muted-foreground">{t("Walk in, pick a free space and try your product in it. It is then filled in on your application.")}</p><ShopRow st={st} from="maker" /></>
            : <p className="mt-2 text-muted-foreground" data-testid="no-shops-yet">{t("No shop has joined yet. Shops appear here once InRaf has approved them.")}</p>}
          <div className="mt-6 flex flex-wrap items-center gap-4 rounded-3xl bg-accent/60 px-6 py-4">
            <p>{t("Not sure yet? Walk through a demo shop first.")}</p>
            <Link href="/demo" className="inline-flex min-h-11 items-center rounded-full border border-border bg-background px-5 py-2 font-semibold hover:border-primary/40" data-testid="link-maker-demo">{t("Start the demo")}</Link>
          </div>
        </div>
      )}

      {/* Three steps */}
      <div className="mx-auto mt-8 grid max-w-6xl gap-5 lg:grid-cols-[1.25fr_1fr_1fr]">
        <StepCard n={1} title={t("Pick your retail shelf")}>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t("Retail channel")}>
            {OPPORTUNITIES.map((o) => {
              const Icon = ICON[o.id]; const on = channel === o.id;
              const stores = storesFor(st, o.id); const free = stores.reduce((sum, x) => sum + freeShelves(st, x), 0);
              return (
                <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => setChannel(o.id)} data-testid={`channel-${o.id}`}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 px-2 py-3 text-center transition ${on ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}>
                  <Icon className={`h-6 w-6 ${on ? "text-primary" : "text-foreground/70"}`} strokeWidth={1.6} />
                  <span className="text-xs font-semibold leading-tight">{t(SHORT[o.id])}</span>
                  <span className="text-[10px] text-muted-foreground" data-testid={`count-${o.id}`}>{stores.length ? t("{count} shelf", { count: free }, "{count} shelves") : t("Coming soon")}</span>
                </button>
              );
            })}
          </div>
          <ChannelNote id={channel} st={st} />
        </StepCard>

        <StepCard n={2} title={t("Choose product type")}>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("Product type")}>
            {([["standard", msg("Standard retail"), msg("Your own products at full price"), Package], ["near-expiry", msg("Near-expiry"), msg("Stock close to its date, sold at a discount"), Clock]] as const).map(([k, l, h, Icon]) => {
              const on = type === k;
              return (
                <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setType(k)} data-testid={`type-${k}`}
                  className={`flex flex-col items-center gap-2 rounded-2xl border-2 px-3 py-4 text-center transition ${on ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}>
                  <span className={`relative h-6 w-11 rounded-full transition ${on ? "bg-primary" : "bg-muted"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "start-[22px]" : "start-0.5"}`} /></span>
                  <Icon className="h-5 w-5 text-foreground/70" strokeWidth={1.6} />
                  <span className="text-sm font-semibold leading-tight">{t(l)}</span>
                  <span className="text-[11px] leading-snug text-muted-foreground">{t(h)}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{type === "near-expiry" ? t("Shows stores that accept food and drinks. Products need their expiry date and must not be expired.") : t("Rent the shelf (monthly rent) or place products on consignment (the store keeps a commission). You choose on the store page.")}</p>
        </StepCard>

        <StepCard n={3} title={t("Your roadmap")}>
          <div className="flex gap-1" aria-hidden="true">
            {ROADMAP.map((_, i) => <span key={i} className={`h-2.5 flex-1 rounded-full ${i === 0 ? "bg-primary/40" : i === 1 ? "bg-primary" : "bg-muted"}`} />)}
          </div>
          <ol className="mt-3 grid grid-cols-3 gap-2 text-center">
            {ROADMAP.map((r, i) => (
              <li key={r.t}><p className="text-xs font-bold">{i + 1}. {t(r.t)}</p><p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{t(r.d)}</p></li>
            ))}
          </ol>
          {shop && (
            <div className="mt-5 rounded-2xl border-2 border-primary bg-primary/5 p-4 text-sm" data-testid="chosen-space">
              <p className="text-xs font-semibold text-primary">{t("Your chosen space")}</p>
              <p className="font-semibold">{group ? groupName(group) : t("Shelf")} · {shop.name}</p>
              <p className="text-muted-foreground">{t("{amount} a month", { amount: eurShort(rentOf(shop, chosen!.slot)) })}</p>
              <button type="button" onClick={() => { clearChosen(); setChosen(null); }} className="mt-1 min-h-9 underline" data-testid="button-clear-chosen">{t("Remove")}</button>
            </div>
          )}
          <button type="button" onClick={start} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3.5 font-semibold text-primary-foreground shadow-[0_8px_24px_-10px_hsl(12_72%_52%/.6)] transition hover:-translate-y-0.5" data-testid="button-start-application">
            {t("Start application")} <ArrowRight className="h-4 w-4" />
          </button>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">{t("Timing depends on the store owner and InRaf's review. Nothing is charged until both sides sign.")}</p>
        </StepCard>
      </div>

      <div className="mx-auto mt-6 grid max-w-6xl gap-3 text-sm md:grid-cols-2">
        <p className="rounded-2xl bg-muted/60 px-5 py-3"><b>{t("Model A · Rent a shelf.")}</b> <span className="text-muted-foreground">{t("Monthly rent; you manage your own products.")}</span></p>
        <p className="rounded-2xl bg-muted/60 px-5 py-3"><b>{t("Model B · Consignment.")}</b> <span className="text-muted-foreground">{t("No rent; the store sells for you and keeps a commission.")}</span></p>
      </div>
      <p className="mx-auto mt-3 max-w-3xl text-center text-xs text-muted-foreground">{t("Holding an InRaf token doesn't give you a shelf by itself: your rights to a shelf come from the contract you sign with the store.")}</p>
    </section>
  );
}

function StepCard({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * n, duration: 0.35 }}
      className="flex flex-col rounded-[1.75rem] border border-border bg-card p-6 shadow-[0_24px_60px_-45px_rgba(120,60,30,.5)]" data-testid={`step-${n}`}>
      <p className="font-display text-xl font-bold">{t("Step {n}: {title}", { n, title })}</p>
      <div className="mt-4 flex-1">{children}</div>
    </motion.div>
  );
}

/** What the picked channel offers right now, from real stores. */
function ChannelNote({ id, st }: { id: OpportunityId; st: ReturnType<typeof useStore> }) {
  const o = OPPORTUNITIES.find((x) => x.id === id)!;
  const stores = storesFor(st, id);
  const samples = stores.filter((x) => x.seeded).length;
  const countries = geography(st, stores).size;
  return (
    <p className="mt-3 text-xs text-muted-foreground" data-testid="channel-note">
      <b className="text-foreground">{t(o.title)}.</b> {t(o.text)} {(() => {
        if (!stores.length) return t("First stores coming soon.");
        const v = { stores: t("{count} store", { count: stores.length }, "{count} stores"), countries: t("{count} country", { count: countries }, "{count} countries"), samples };
        return !samples ? t("{stores} in {countries}.", v) : samples === stores.length ? t("{stores} (samples) in {countries}.", v) : t("{stores} ({samples} sample) in {countries}.", v);
      })()}
    </p>
  );
}

/** One product film: loops silently, wide. Clicking anywhere on the card opens the full film with sound; it doesn't
 *  navigate — the journey starts from "Start application". */
export function FilmCard({ product, kicker }: { product: ProductId; kicker: string }) {
  const j = PRODUCT_JOURNEY[product];
  const [watch, setWatch] = useState(false);
  return (
    <motion.article initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
      className="group overflow-hidden rounded-[1.75rem] border border-border bg-card shadow-[0_30px_70px_-50px_rgba(120,60,30,.6)]" data-testid={`film-${product}`}>
      <button type="button" onClick={() => setWatch(true)} aria-label={t("Watch the {product} film with sound", { product: t(j.title) })} className="block w-full text-start focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-ring/30" data-testid={`watch-${product}`}>
        <div className="relative aspect-video bg-black">
          <LoopVideo src={j.video.preview} className="transition duration-700 group-hover:scale-[1.02]" />
          <span className="absolute bottom-3 start-3 inline-flex items-center gap-1.5 rounded-full bg-background/90 px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur group-hover:bg-background">
            <Volume2 className="h-3.5 w-3.5 text-primary" />{t("Watch with sound")}
          </span>
        </div>
        <span className="flex items-center justify-between gap-4 p-5">
          <span className="min-w-0">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-primary">{kicker}</span>
            <span className="font-display block text-2xl font-bold leading-tight">{t(j.title)}</span>
            <span className="mt-1 block text-sm text-muted-foreground">{t(j.summary)}</span>
          </span>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition group-hover:scale-105"><Play className="h-4 w-4 fill-current" /></span>
        </span>
      </button>
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>{watch && <Player product={product} startAt={0} onClose={() => setWatch(false)} />}</AnimatePresence>,
        document.body,
      )}
    </motion.article>
  );
}
