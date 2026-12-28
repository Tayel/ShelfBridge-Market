/**
 * The shop drawing as an earnings tool: tap the spots you could spare and see what they might bring in. With the walk-in
 * switched on, the same spots can be seen inside a 3D demo shop in each country. The 3D loads only when asked for.
 */
import { useMemo, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { SceneInteractive, sceneHotspots } from "@/components/owner-scenes";
import { Segmented } from "@/components/shell";
import { CountryPills, DEMO_NAMES, DemoBadge } from "@/components/walkin-bits";
import { ShopWalkIn, type Lang } from "@/walkin/ShopWalkIn";
import type { SpaceId } from "@/walkin/spaces";
import { STYLES, spacesOfSpot, spotOfSpace, walkInOf } from "@/lib/walkin-shop";
import { WALKIN } from "@/lib/walkin-on";
import { countryName } from "@/lib/data";
import { shopEstimate, planLabelOf } from "@/lib/calculators";
import { useStore } from "@/lib/store";
import { pricingOf } from "@/lib/pricing";
import { eur, eurShort } from "@/lib/util";
import type { ShopStyle, VenueType } from "@/lib/types";
import { getLocale, t, msg } from "@/i18n";

const PLACES: { id: VenueType; label: string }[] = [
  { id: "street", label: msg("Street retail") },
  { id: "cafe", label: msg("Restaurant & café") },
  { id: "supermarket", label: msg("Supermarket & grocery") },
  { id: "hotel", label: msg("Hotel") },
  { id: "mall", label: msg("Shopping mall") },
];

export function ShelfSpots() {
  const p = pricingOf(useStore());
  const [venue, setVenue] = useState<VenueType>("street");
  const [selected, setSelected] = useState<string | null>(null);
  const [on, setOn] = useState<Record<string, boolean>>({ wall: true });
  const [in3d, setIn3d] = useState(false);
  const [style, setStyle] = useState<ShopStyle>("pt");
  const [tapped, setTapped] = useState<SpaceId | null>(null);
  const spots = sceneHotspots(venue);
  const chosen = spots.filter((s) => on[s.id]);
  const total = chosen.reduce((sum, s) => sum + s.price, 0);
  // One maker in each chosen spot, at the example prices.
  const e = shopEstimate({ spaces: chosen.length, rent: chosen.length ? total / chosen.length : 0, occupancyPct: 100 }, p);
  const pick = (v: VenueType) => { setVenue(v); setSelected(null); setOn({ [sceneHotspots(v)[1]!.id]: true }); };
  // In the picture, the first tap offers the spot and zooms in; the list beside it takes a spot off again.
  const tap = (id: string | null) => { setSelected(id); if (id) setOn((o) => ({ ...o, [id]: true })); };
  const toggle = (id: string) => { setSelected(on[id] ? null : id); setOn((o) => ({ ...o, [id]: !o[id] })); };
  const ids = selected ? spacesOfSpot(venue, selected) : [];
  const shop3d = useMemo(() => {
    const listed = sceneHotspots(venue).flatMap((s) => spacesOfSpot(venue, s.id)); // only the spots in the list, so every tap counts
    return { ...walkInOf({
      id: `spots-${venue}`, name: DEMO_NAMES[style], place: venue, style, held: new Set(), tr: t, taken: "", numbered: true,
      spots: sceneHotspots(venue).map((s, i) => ({ id: s.id, active: !!on[s.id], price: s.price, size: { w: 0, h: 0, d: 0 }, slots: [i] })),
    }), only: listed };
  }, [venue, style, on]);
  return (
    <div data-testid="shelf-spots">
      <div className="mb-5 flex flex-wrap justify-center gap-2" role="group" aria-label={t("Kind of shop")}>
        {PLACES.map((x) => (
          <button key={x.id} type="button" aria-pressed={venue === x.id} onClick={() => pick(x.id)} data-testid={`spots-${x.id}`}
            className={`rounded-full border px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 ${venue === x.id ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/40"}`}>{t(x.label)}</button>
        ))}
      </div>
      {WALKIN && (
        <div className="mb-5 flex flex-col items-center gap-3">
          <Segmented value={in3d ? "3d" : "drawing"} options={[{ id: "drawing", label: t("Drawing") }, { id: "3d", label: t("Walk around in 3D") }]} onChange={(v) => setIn3d(v === "3d")} />
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm [&>div]:justify-center">
            <span className="text-muted-foreground">{t("Walk into a 3D demo shop in")}</span>
            <CountryPills value={in3d ? style : null} onChange={(s) => { setStyle(s); setIn3d(true); }} label={t("Walk into a 3D demo shop in")} />
          </div>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
        <div className="min-w-0 self-start">
        <div className="relative overflow-hidden rounded-[2rem] border border-border bg-muted" data-testid="spots-picture">
          {in3d ? <ShopWalkIn slim role="owner" lang={getLocale() as Lang} shop={shop3d} openSpace={tapped && ids.includes(tapped) ? tapped : ids[0]}
            onSpaceOpened={(s) => { const id = spotOfSpace(venue, s); setTapped(s); if (id && id !== selected) tap(id); }} />
          : <SceneInteractive key={venue} venue={venue} selected={selected} active={on} onSelect={tap} />}
          {in3d && <div className="pointer-events-none absolute end-3 top-3"><DemoBadge /></div>}
          {selected && <button type="button" onClick={() => setSelected(null)} className="absolute start-3 top-3 inline-flex items-center gap-1 rounded-full bg-background/90 px-3 py-1.5 text-xs font-semibold shadow backdrop-blur" data-testid="spots-zoom-out"><ArrowLeft className="h-3.5 w-3.5" /> {t("Whole space")}</button>}
        </div>
        {in3d && <p className="mt-3 text-center text-sm text-muted-foreground" data-testid="spots-3d-note">{selected && !ids.length
          ? t("This spot is only in the drawing. The 3D shop has nothing like it yet.")
          : t("A {country}-style demo shop, not a real one. Tap a numbered spot to stand in front of it.", { country: t(countryName(STYLES.find((x) => x.id === style)!.country)) })}</p>}
        </div>
        <div className="flex flex-col rounded-[2rem] border border-border bg-card p-5 md:p-6">
          <ul className="space-y-2">
            {spots.map((s, i) => (
              <li key={s.id}>
                <button type="button" aria-pressed={!!on[s.id]} onClick={() => toggle(s.id)} data-testid={`spot-${s.id}`}
                  className={`flex w-full items-center gap-3 rounded-2xl border-2 px-3 py-2.5 text-start transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 ${on[s.id] ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}>
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${on[s.id] ? "bg-primary" : "bg-foreground/70"}`}>{on[s.id] ? <Check className="h-4 w-4" /> : i + 1}</span>
                  <span className="min-w-0 flex-1 font-semibold leading-tight">{t(s.label)}{in3d && !spacesOfSpot(venue, s.id).length && <span className="block text-xs font-normal text-muted-foreground">{t("In the drawing only")}</span>}</span>
                  <span className="shrink-0 tabular-nums">{eurShort(s.price)}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-5" aria-live="polite">
            <p className="flex justify-between gap-4"><span>{t("Rent from makers")}</span><span dir="ltr" className="font-semibold tabular-nums">{eur(e.gross)}</span></p>
            <p className="mt-1 flex justify-between gap-4"><span>{t("InRaf plan")}{e.plan ? ` · ${t(planLabelOf(e.plan))}` : ""}</span><span dir="ltr" className="font-semibold tabular-nums">{e.planCost ? `−${eur(e.planCost)}` : eur(0)}</span></p>
            <p className="mt-3 flex items-baseline justify-between gap-4 border-t border-foreground/20 pt-3"><span className="font-semibold">{t("Left for you each month")}</span><span className="font-display text-3xl font-extrabold tabular-nums text-primary" data-testid="spots-net">{eur(e.net)}</span></p>
          </div>
        </div>
      </div>
      <p className="mt-4 text-center text-sm text-muted-foreground">{t("Example prices with one maker in each spot, before tax. You set your own prices, and rent depends on makers choosing your shop.")}</p>
    </div>
  );
}
