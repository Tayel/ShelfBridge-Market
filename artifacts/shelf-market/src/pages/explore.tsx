import { freeCount, isListed } from "@/lib/units";
import { useMemo, useState } from "react";
import { ProductVideo } from "@/components/product-video";
import { Link, useLocation } from "wouter";
import { Check } from "lucide-react";
import { HowItWorks, JourneySteps, ProductSwitch, useProduct } from "@/components/product-bits";
import { motion } from "framer-motion";
import { Map as MapIcon, List, MapPin, SlidersHorizontal, Store, Users } from "lucide-react";
import { Shell, PrimaryButton, GhostButton } from "@/components/shell";
import { ShelfArt } from "@/components/shelf-art";
import { coverOf } from "@/components/photos";
import { Field, Modal, inputCls } from "@/components/kit";
import { ListingBadges, Rating, SaveHeart, ShopsMap, priceText } from "@/components/listing-bits";
import { rentOf } from "@/lib/ops";
import { BUSINESSES, CATEGORIES, FEATURES, PRICING_LABEL, PRODUCT_JOURNEY, SHELF_TYPES, countryName, shelfTypeLabel, shopServes, type ProductId } from "@/lib/data";
import { isFavourite } from "@/lib/reviews";
import { pendingSlots } from "@/lib/selectors";
import { isMine, useSession, useStore, eur } from "@/lib/store";
import { LaunchNote, usePageMeta } from "@/components/marketing";
import { today } from "@/lib/util";
import { t } from "@/i18n";
import type { PricingModel, Shop, ShelfType } from "@/lib/types";

function Chip({ on, onClick, children, id }: { on: boolean; onClick: () => void; children: React.ReactNode; id: string }) {
  return (
    <button onClick={onClick} aria-pressed={on} data-testid={id}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-sm transition active:scale-95 ${on ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground/30"}`}>
      {children}
    </button>
  );
}

interface Filters {
  min: number; max: number; types: ShelfType[]; traffic: number; pricing: PricingModel[];
  features: string[]; biz: string[]; instant: boolean; favourite: boolean; openOnly: boolean; freeOnly: boolean; minFree: number;
}
const NO_FILTERS: Filters = { min: 0, max: 0, types: [], traffic: 0, pricing: [], features: [], biz: [], instant: false, favourite: false, openOnly: false, freeOnly: false, minFree: 0 };
/** Lease lengths in months (0 = any) and shoppers-a-day thresholds (0 = any); labels are written at render. */
const LENGTHS = [{ v: 0 }, { v: 1 }, { v: 3 }, { v: 6 }, { v: 12 }];
const TRAFFIC = [{ v: 0 }, { v: 200 }, { v: 350 }, { v: 500 }];
const toggle = <T,>(a: T[], v: T) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);

function matches(s: Shop, f: Filters, where: string, what: string, months: number, free: number) {
  const L = s.listing;
  return (where === "all" || s.city === where)
    && (what === "all" || s.categories.includes(what))
    && (!months || s.terms.months <= months)
    && (!f.min || rentOf(s) >= f.min) && (!f.max || rentOf(s) <= f.max)
    && (!f.types.length || f.types.includes(L.shelfType))
    && L.footTraffic >= f.traffic
    && (!f.pricing.length || f.pricing.includes(L.pricing))
    && f.features.every((x) => L.features.includes(x))
    && (!f.biz.length || f.biz.includes(s.business))
    && (!f.instant || L.instantBook)
    && (!f.favourite || isFavourite(s))
    && (!f.openOnly || L.access === "open")
    && (!f.freeOnly || free > 0) && free >= f.minFree;
}

const activeCount = (f: Filters) =>
  [f.min || f.max, f.types.length, f.traffic, f.pricing.length, f.features.length, f.biz.length, f.instant, f.favourite, f.openOnly, f.freeOnly || f.minFree].filter(Boolean).length;

/** What each product sells: near-date food and drinks; national products of any kind at the airport. */
const PRODUCT_CATS: Record<ProductId, string[]> = { expiring: ["food", "drinks"], flying: ["food", "craft", "textile", "beauty"] };

export default function Explore() {
  const product = useProduct();
  return <ExploreFor product={product} key={product ?? "all"} />;
}

function ExploreFor({ product }: { product: ProductId | null }) {
  const st = useStore();
  const [, go] = useLocation();
  usePageMeta("/explore");
  const j = product ? PRODUCT_JOURNEY[product] : null;
  const [where, setWhere] = useState("all");
  const [start, setStart] = useState(today());
  const [months, setMonths] = useState(0);
  const [what, setWhat] = useState("all");
  const [f, setF] = useState<Filters>(NO_FILTERS);
  const [draft, setDraft] = useState<Filters>(NO_FILTERS);
  const [open, setOpen] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  const approved = useMemo(() => st.shops.filter((s) => isListed(s) && (!product || shopServes(s, product))), [st.shops, product]);
  const freeOf = (s: Shop) => freeCount(st, s);
  const cities = [...new Set(approved.map((s) => s.city))].sort();
  const shops = useMemo(() => approved.filter((s) => matches(s, f, where, what, months, freeOf(s))), [approved, f, where, what, months, st.tokens]);
  const draftCount = approved.filter((s) => matches(s, draft, where, what, months, freeOf(s))).length;
  const n = activeCount(f);
  const quick = (patch: Partial<Filters>) => setF((x) => ({ ...x, ...patch }));
  const qs = `?start=${start}${months ? `&months=${months}` : ""}${product ? `&product=${product}` : ""}`;

  return (
    <Shell title={j ? t("Find a shelf · {product}", { product: t(j.title) }) : t("Find a shelf to rent")} back={product ? `/start?as=holder&product=${product}` : "/for-makers"}>
      {!j || !product ? (
        <div className="max-w-2xl pt-2"><h1 className="font-display text-[2.6rem] font-extrabold leading-[1] tracking-[-0.02em] md:text-6xl">{t("Find Your Shelf")}</h1><p className="mt-4 text-lg text-muted-foreground">{t("Shelves in independent shops. Filter, compare and check the numbers before you apply.")}</p></div>
      ) : <>
      <div className="mb-8 flex flex-col items-center gap-4">
        <JourneySteps at={3} />
        <ProductSwitch value={product} onChange={(p) => go(`/explore?product=${p}`)} />
      </div>
      <section className="grid items-center gap-8 lg:grid-cols-[1.1fr_1fr]" data-testid={`explore-hero-${product}`}>
        <div className="text-center lg:text-start">
          <p className="mb-3 inline-block rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{t(j.title)} · {t(j.holder.who)}</p>
          <h1 className="font-display text-4xl font-extrabold leading-[1] md:text-5xl">{t(j.holder.title)}</h1>
          <p className="mt-4 text-muted-foreground">{t(j.holder.pitch)}</p>
          <ul className="mt-5 space-y-2 text-start text-sm">
            {j.holder.promises.map((x) => (
              <li key={x.title} className="flex gap-2.5"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Check className="h-3 w-3" /></span><span><b>{t(x.title)}.</b> <span className="text-muted-foreground">{t(x.text)}</span></span></li>
            ))}
          </ul>
        </div>
        <figure className="overflow-hidden rounded-[2rem] border border-border">
          <ProductVideo product={product} className="aspect-[590/242]" alt={product === "flying" ? t("A Made in Our Country shop at an airport gate") : t("A neighbourhood grocery with an About to Expire shelf")} />
        </figure>
      </section>
      <h2 className="font-display mt-12 text-center text-3xl font-bold">{t(j.holder.cta)}</h2></>}

      <div className="mx-auto mt-6 grid max-w-4xl gap-2 rounded-[2rem] border border-border p-2 shadow-[0_12px_40px_-24px_rgba(60,40,20,.35)] grid-cols-2 sm:grid-cols-4" data-testid="search-bar">
        <label className="flex flex-col rounded-3xl px-4 py-2 hover:bg-muted">
          <span className="text-xs font-semibold">{t("Where")}</span>
          <select value={where} onChange={(e) => setWhere(e.target.value)} className="bg-transparent text-sm text-muted-foreground outline-none" data-testid="select-where">
            <option value="all">{t("Anywhere")}</option>
            {cities.map((c) => <option key={c} value={c}>{c}, {t(countryName(approved.find((s) => s.city === c)!.country))}</option>)}
          </select>
        </label>
        <label className="flex flex-col rounded-3xl px-4 py-2 hover:bg-muted">
          <span className="text-xs font-semibold">{t("Start")}</span>
          <input type="date" min={today()} value={start} onChange={(e) => setStart(e.target.value || today())} className="bg-transparent text-sm text-muted-foreground outline-none" data-testid="input-search-start" />
        </label>
        <label className="flex flex-col rounded-3xl px-4 py-2 hover:bg-muted">
          <span className="text-xs font-semibold">{t("For how long")}</span>
          <select value={months} onChange={(e) => setMonths(Number(e.target.value))} className="bg-transparent text-sm text-muted-foreground outline-none" data-testid="select-length">
            {LENGTHS.map((x) => <option key={x.v} value={x.v}>{x.v ? t("{count} month", { count: x.v }, "{count} months") : t("Any length")}</option>)}
          </select>
        </label>
        <label className="flex flex-col rounded-3xl px-4 py-2 hover:bg-muted">
          <span className="text-xs font-semibold">{t("What you sell")}</span>
          <select value={what} onChange={(e) => setWhat(e.target.value)} className="bg-transparent text-sm text-muted-foreground outline-none" data-testid="select-what">
            <option value="all">{product === "flying" ? t("Any national product") : product ? t("Food or drinks") : t("Any product")}</option>
            {CATEGORIES.filter((c) => !product || PRODUCT_CATS[product].includes(c.id)).map((c) => <option key={c.id} value={c.id}>{t(c.label)}</option>)}
          </select>
        </label>
      </div>

      <div className="mt-6 flex items-center gap-2 overflow-x-auto pb-1">
        <Chip on={n > 0} onClick={() => { setDraft(f); setOpen(true); }} id="button-filters"><SlidersHorizontal className="h-4 w-4" />{t("Filters")}{n ? ` · ${n}` : ""}</Chip>
        <Chip on={f.freeOnly} onClick={() => quick({ freeOnly: !f.freeOnly })} id="chip-available">{t("Available now")}</Chip>
        <Chip on={f.instant} onClick={() => quick({ instant: !f.instant })} id="chip-instant">{t("Instant book")}</Chip>
        <Chip on={f.favourite} onClick={() => quick({ favourite: !f.favourite })} id="chip-favourite">{t("Maker favourite")}</Chip>
        {SHELF_TYPES.map((ty) => <Chip key={ty.id} on={f.types.includes(ty.id)} onClick={() => quick({ types: toggle(f.types, ty.id) })} id={`chip-type-${ty.id}`}>{t(ty.label)}</Chip>)}
        <Chip on={f.features.includes("restock")} onClick={() => quick({ features: toggle(f.features, "restock") })} id="chip-restock">{t("Shop restocks")}</Chip>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <p className="text-sm text-muted-foreground" data-testid="text-result-count">{product === "flying"
          ? t("{count} airport shop with shelves", { count: shops.length }, "{count} airport shops with shelves")
          : product ? t("{count} neighbourhood shop with shelves", { count: shops.length }, "{count} neighbourhood shops with shelves") : t("{count} shop", { count: shops.length }, "{count} shops")}</p>
        <button onClick={() => setShowMap((m) => !m)} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-sm lg:hidden" data-testid="button-toggle-map">
          {showMap ? <><List className="h-4 w-4" />{t("List")}</> : <><MapIcon className="h-4 w-4" />{t("Map")}</>}
        </button>
      </div>

      {approved.length === 0 ? <div className="mt-6"><LaunchNote side="shop" /></div> : shops.length === 0 ? (
        <div className="mt-16 flex flex-col items-center text-center text-muted-foreground" data-testid="empty-shops">
          <ShelfArt tiers={2} hue={30} fill={[null, null]} className="w-40" />
          <p className="mt-4">{t("No shelves match. Try fewer filters.")}</p>
          <GhostButton onClick={() => { setF(NO_FILTERS); setWhere("all"); setWhat("all"); setMonths(0); }} data-testid="button-clear-all">{t("Clear search and filters")}</GhostButton>
        </div>
      ) : (
        <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_420px]">
          <div className={`grid content-start gap-5 sm:grid-cols-2 ${showMap ? "hidden lg:grid" : ""}`}>
            {shops.map((s, i) => <ShopCard key={s.id} shop={s} i={i} months={months} qs={qs} active={active === s.id} saved={st.saved.includes(s.id)} free={freeOf(s)} pending={pendingSlots(st, s.id)} />)}
          </div>
          <div className={showMap ? "" : "hidden lg:block"}>
            <div className="lg:sticky lg:top-20 lg:h-[calc(100dvh-7rem)]">
              <ShopsMap shops={shops} active={active} onPick={(id) => { setActive(id); setShowMap(false); setTimeout(() => document.querySelector(`[data-testid="card-shop-${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); }} />
            </div>
          </div>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={t("Filters")} wide>
        <div className="max-h-[60vh] space-y-6 overflow-y-auto pe-1">
          <section>
            <p className="font-semibold">{t("Monthly rent")}</p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <Field label={t("Minimum (EUR)")}><input type="number" min={0} value={draft.min || ""} placeholder={t("No minimum")} onChange={(e) => setDraft({ ...draft, min: Number(e.target.value) })} className={inputCls} data-testid="input-price-min" /></Field>
              <Field label={t("Maximum (EUR)")}><input type="number" min={0} value={draft.max || ""} placeholder={t("No maximum")} onChange={(e) => setDraft({ ...draft, max: Number(e.target.value) })} className={inputCls} data-testid="input-price-max" /></Field>
            </div>
          </section>
          <section>
            <p className="font-semibold">{t("Shelves available")}</p>
            <div className="mt-2 flex flex-wrap gap-2">{[0, 1, 2, 4].map((n) => <Chip key={n} on={draft.minFree === n} onClick={() => setDraft({ ...draft, minFree: n })} id={`chip-free-${n}`}>{n ? t("{count} or more", { count: n }) : t("Any")}</Chip>)}</div>
          </section>
          <FilterGroup title={t("Shelf type")} options={SHELF_TYPES.map((ty) => ({ id: ty.id, label: ty.label }))} value={draft.types} onChange={(v) => setDraft({ ...draft, types: v as ShelfType[] })} />
          <section>
            <p className="font-semibold">{t("Shoppers a day")}</p>
            <div className="mt-2 flex flex-wrap gap-2">{TRAFFIC.map((x) => <Chip key={x.v} on={draft.traffic === x.v} onClick={() => setDraft({ ...draft, traffic: x.v })} id={`chip-traffic-${x.v}`}>{x.v ? t("{count}+ a day", { count: x.v }) : t("Any")}</Chip>)}</div>
          </section>
          <FilterGroup title={t("How rent is charged")} options={(Object.keys(PRICING_LABEL) as PricingModel[]).map((k) => ({ id: k, label: PRICING_LABEL[k] }))} value={draft.pricing} onChange={(v) => setDraft({ ...draft, pricing: v as PricingModel[] })} />
          <FilterGroup title={t("What the shop offers")} options={FEATURES} value={draft.features} onChange={(v) => setDraft({ ...draft, features: v })} />
          <FilterGroup title={t("Type of shop")} options={BUSINESSES.map((b) => ({ id: b.code, label: b.label }))} value={draft.biz} onChange={(v) => setDraft({ ...draft, biz: v })} />
          <section>
            <p className="font-semibold">{t("Booking and access")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Chip on={draft.instant} onClick={() => setDraft({ ...draft, instant: !draft.instant })} id="filter-instant">{t("Instant book")}</Chip>
              <Chip on={draft.favourite} onClick={() => setDraft({ ...draft, favourite: !draft.favourite })} id="filter-favourite">{t("Maker favourite")}</Chip>
              <Chip on={draft.openOnly} onClick={() => setDraft({ ...draft, openOnly: !draft.openOnly })} id="filter-open">{t("Open to any token")}</Chip>
            </div>
          </section>
        </div>
        <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
          <GhostButton onClick={() => setDraft(NO_FILTERS)} data-testid="button-clear-filters">{t("Clear all")}</GhostButton>
          <PrimaryButton onClick={() => { setF(draft); setOpen(false); }} data-testid="button-apply-filters">{t("Show {count} shop", { count: draftCount }, "Show {count} shops")}</PrimaryButton>
        </div>
      </Modal>
      {product && <HowItWorks product={product} />}
    </Shell>
  );
}

function FilterGroup({ title, options, value, onChange }: { title: string; options: { id: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <section>
      <p className="font-semibold">{title}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => <Chip key={o.id} on={value.includes(o.id)} onClick={() => onChange(toggle(value, o.id))} id={`filter-${o.id}`}>{t(o.label)}</Chip>)}
      </div>
    </section>
  );
}

export function ShopCard({ shop: s, i, months, qs = "", active, saved, free, pending = 0 }: { shop: Shop; i: number; months: number; qs?: string; active?: boolean; saved: boolean; free: number; pending?: number }) {
  const session = useSession();
  const L = s.listing;
  const term = months || s.terms.months;
  const cover = coverOf(s.photos);
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }}>
      <Link href={`/explore/${s.id}${qs}`} data-testid={`card-shop-${s.id}`}
        className={`group block rounded-[1.75rem] border p-4 transition hover:-translate-y-1 hover:shadow-[0_24px_50px_-28px_rgba(120,60,30,.4)] ${active ? "border-foreground" : "border-border"}`}>
        <div className={`relative overflow-hidden rounded-2xl ${cover ? "aspect-[4/3]" : "p-4"}`} style={cover ? undefined : { background: `hsl(${s.hue} 50% 97%)` }}>
          {cover
            ? <img src={cover.url} alt={`${s.name}: ${cover.caption || t("the shelf")}`} loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" data-testid={`img-cover-${s.id}`} />
            : <ShelfArt tiers={Math.min(s.tiers, 3)} hue={s.hue} className="mx-auto h-32 transition duration-500 group-hover:scale-105" />}
          {s.photos.length > 1 && <span className="absolute bottom-3 start-3 rounded-full bg-background/90 px-2.5 py-1 text-xs font-semibold shadow-sm">{t("{count} photo", { count: s.photos.length }, "{count} photos")}</span>}
          <div className="absolute start-3 top-3 flex flex-wrap gap-1.5"><ListingBadges shop={s} /></div>
          <SaveHeart shopId={s.id} saved={saved} className="absolute end-3 top-3" />
        </div>
        <div className="mt-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display truncate text-lg font-bold">{s.name}</h2>
            <p className="flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-3.5 w-3.5 shrink-0" />{s.city}, {t(countryName(s.country))}</p>
          </div>
          <Rating shop={s} compact />
        </div>
        <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
          {t(shelfTypeLabel(L.shelfType))}{L.footTraffic > 0 && <> · <Users className="h-3.5 w-3.5" />{t("{count}/day", { count: L.footTraffic })}</>}
        </p>
        <p className="mt-2 text-sm">
          <b className="font-display text-base">{priceText(s)}</b>
        </p>
        <p className="text-xs text-muted-foreground" data-testid={`text-total-${s.id}`}>{L.pricing === "share" ? t("No fixed rent") : t("{amount} rent for {months} mo, before tax", { amount: eur(rentOf(s) * term), months: term })}{s.terms.deposit ? ` · ${t("{amount} deposit", { amount: eur(s.terms.deposit) })}` : ""}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className={`rounded-full px-2.5 py-1 ${free ? "bg-secondary text-secondary-foreground" : "bg-muted text-muted-foreground"}`}>{free ? t("{count} available", { count: free }) : t("Unavailable")}</span>
          {pending > 0 && <span className="rounded-full bg-accent px-2.5 py-1 text-accent-foreground">{t("{count} pending", { count: pending })}</span>}
          {L.cancellation === "flexible" && <span className="rounded-full bg-muted px-2.5 py-1">{t("Flexible cancellation")}</span>}
          {isMine(s, session) && <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-accent-foreground"><Store className="h-3 w-3" />{t("Yours")}</span>}
        </div>
      </Link>
    </motion.div>
  );
}
