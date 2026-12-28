/** Pieces of the shop walk-in used on several pages: shop pictures, the row of real shops, the demo picture, the list of spaces. */
import { useState } from "react";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { SceneArt } from "@/components/owner-scenes";
import { ShopFront } from "@/walkin/ShopFront";
import type { SpaceId } from "@/walkin/spaces";
import { countryName } from "@/lib/data";
import { placeOf } from "@/lib/opportunities";
import { freeCount, isListed } from "@/lib/units";
import { STYLES, groupsOf, styleOf, type SpaceGroup } from "@/lib/walkin-shop";
import { eurShort } from "@/lib/util";
import type { Shop, ShopSpot, ShopStyle, State, VenueType } from "@/lib/types";
import { t } from "@/i18n";

/** The example shop of each country, as named on its sign. Demo only: none of them is a real shop. */
export const DEMO_NAMES: Record<ShopStyle, string> = { pt: "Casa Alma", hu: "Aranykapu", tr: "Lale Han", eg: "Beit El Fanous", ae: "Dar Al Noor" };

export const NewBadge = () => <span className="inline-block rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">{t("New")}</span>;
export const DemoBadge = () => <span className="inline-block rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground" data-testid="demo-badge">{t("Demo")}</span>;

/** A street shop's front with its real name on the sign; the drawing for every other kind of place. */
export function ShopPicture({ shop, shape, className = "" }: { shop: Shop; shape: "wide" | "tall"; className?: string }) {
  const place = placeOf(shop);
  return place === "street"
    ? <ShopFront country={styleOf(shop)} name={shop.name} shape={shape} className={className} />
    : <SceneArt venue={place} className={className} />;
}

/** Real shops only: created by an owner, approved by InRaf, still open, with something to rent. */
export const walkInShops = (st: State) => st.shops.filter((x) => isListed(x) && !x.seeded && !x.legacy && freeCount(st, x) > 0);

export function ShopRow({ st, from }: { st: State; from?: "maker" }) {
  return (
    <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="walkin-shops">
      {walkInShops(st).map((x) => (
        <li key={x.id}>
          <Link href={`/explore/${x.id}${from ? `?from=${from}` : ""}`} data-testid={`walkin-shop-${x.id}`}
            className="group block h-full overflow-hidden rounded-3xl border border-border bg-card transition hover:-translate-y-1 hover:border-primary/40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30">
            <span className="block aspect-[7/8] overflow-hidden bg-muted"><ShopPicture shop={x} shape="tall" className="h-full w-full object-cover" /></span>
            <span className="block p-4">
              <span className="font-display block break-words text-lg font-bold leading-tight">{x.name}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{x.city}, {t(countryName(x.country))}</span>
              <span className="mt-1 block text-sm font-semibold text-primary">{t("{count} space to rent", { count: freeCount(st, x) }, "{count} spaces to rent")}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function CountryPills({ value, onChange, dark, label }: { value: ShopStyle | null; onChange: (s: ShopStyle) => void; dark?: boolean; label: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {STYLES.map((s) => (
        <button key={s.id} type="button" aria-pressed={value === s.id} onClick={() => onChange(s.id)} data-testid={`style-${s.id}`}
          className={`min-h-11 rounded-full px-4 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40 ${dark
            ? value === s.id ? "bg-white text-black" : "bg-white/20 text-white hover:bg-white/30"
            : value === s.id ? "bg-foreground text-background" : "border border-border hover:border-primary/40"}`}>{t(countryName(STYLES.find((x) => x.id === s.id)!.country))}</button>
      ))}
    </div>
  );
}

export function DemoBanner() {
  const [style, setStyle] = useState<ShopStyle>("pt");
  return (
    <section className="relative overflow-hidden rounded-[2rem] bg-black text-white" data-testid="demo-banner">
      <div className="absolute inset-0 [&_canvas]:h-full [&_canvas]:object-cover"><ShopFront country={style} name={DEMO_NAMES[style]} shape="wide" /></div>
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/5" />
      <div className="relative flex min-h-[30rem] flex-col justify-end p-6 md:p-9">
        <div><DemoBadge /></div>
        <h2 className="font-display mt-3 text-3xl font-bold md:text-4xl">{t("Try a demo shop")}</h2>
        <p className="mt-2 max-w-xl">{t("See how renting works before you join. These are example shops, so nothing in them is for rent.")}</p>
        <div className="mt-4"><CountryPills dark value={style} onChange={setStyle} label={t("Country")} /></div>
        <div className="mt-5"><Link href={`/demo?shop=${style}`} data-testid="button-start-demo" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/60">{t("Start the demo")} <ArrowRight className="h-4 w-4" /></Link></div>
      </div>
    </section>
  );
}

export const groupName = (g: SpaceGroup) => `${t(g.label)}${g.no ? ` ${g.no}` : ""}`;
export const sizeText = (s: ShopSpot["size"]) => t("{w} by {d} cm, {h} cm high", { w: s.w, d: s.d, h: s.h });

/** The spaces still free, one line per space. The same component on the public page and in the owner's "What makers see". */
export function SpaceList({ place, spots, held, onSee, onPick, picked }: {
  place: VenueType; spots: ShopSpot[]; held: Set<number>; onSee?: (s: SpaceId) => void; onPick?: (slot: number) => void; picked?: number | null;
}) {
  const groups = groupsOf(place, spots, held).filter((g) => g.free.length);
  return (
    <ul className="grid gap-x-9 md:grid-cols-2" data-testid="space-list">
      {groups.map((g) => {
        const on = picked !== null && picked !== undefined && g.slots.includes(picked);
        return (
          <li key={`${g.spot.id}-${g.no ?? 0}`} data-testid={`space-${g.spot.id}${g.no ? `-${g.no}` : ""}`} data-free={g.free.length} data-price={g.spot.price}
            className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t py-3 ${on ? "rounded-xl border-primary bg-primary/5 px-3" : "border-border"}`}>
            <span className="min-w-0"><b className="block">{groupName(g)}</b><span className="block text-sm text-muted-foreground">{sizeText(g.spot.size)}</span></span>
            <span className="flex flex-wrap items-center gap-2">
              <b className="me-1">{g.free.length > 1 ? `${g.free.length} × ` : ""}{t("{amount} a month", { amount: eurShort(g.spot.price) })}</b>
              {onSee && g.space && <button type="button" onClick={() => onSee(g.space!)} aria-label={`${t("See it in the shop")}: ${groupName(g)}`} className="min-h-11 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30">{t("See it in the shop")}</button>}
              {onPick && <button type="button" aria-pressed={on} onClick={() => onPick(g.free[0]!)} aria-label={`${t("Choose this space")}: ${groupName(g)}`} data-testid={`pick-${g.spot.id}${g.no ? `-${g.no}` : ""}`} className={`min-h-11 rounded-full border px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 ${on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/40"}`}>{on ? t("Chosen") : t("Choose this space")}</button>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
