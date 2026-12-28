/**
 * "Explore your space": the numbered drawing, the list of spots and the settings of the chosen one, used in the owner
 * steps and on the owner's shop page. With the walk-in switched on it also shows the same spots inside a 3D shop.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Minus, Plus, X } from "lucide-react";
import { SceneInteractive, sceneTitle } from "@/components/owner-scenes";
import { CountryPills } from "@/components/walkin-bits";
import { Segmented } from "@/components/shell";
import { Field, inputCls } from "@/components/kit";
import { ShopWalkIn, type Lang } from "@/walkin/ShopWalkIn";
import type { SpaceId } from "@/walkin/spaces";
import { useUrlParam } from "@/hooks/use-url-param";
import { useIsNarrow } from "@/hooks/use-narrow";
import { localApprox } from "@/lib/data";
import { spotsOf, suggestedSize } from "@/lib/spots";
import { spacesOfSpot, spotOfSpace, walkInOf } from "@/lib/walkin-shop";
import { WALKIN } from "@/lib/walkin-on";
import { eur } from "@/lib/util";
import type { WalkInInfo } from "@/lib/trust-facts";
import type { ShopStyle, SpaceArea, VenueType } from "@/lib/types";
import { getLocale, t, tj, msg } from "@/i18n";

const num = (v: string) => (v === "" ? 0 : Math.max(0, Number(v)));

export function Stepper({ value, set, min, max, label }: { value: number; set: (n: number) => void; min: number; max: number; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label={t("Fewer {what}", { what: t(label) })} onClick={() => set(Math.max(min, value - 1))} className="grid h-9 w-9 place-items-center rounded-full border border-border hover:bg-muted active:scale-90" data-testid={`dec-${label}`}><Minus className="h-4 w-4" /></button>
      <span className="w-10 text-center text-xl font-bold tabular-nums" data-testid={`value-${label}`}>{value}</span>
      <button type="button" aria-label={t("More {what}", { what: t(label) })} onClick={() => set(Math.min(max, value + 1))} className="grid h-9 w-9 place-items-center rounded-full border border-border hover:bg-muted active:scale-90" data-testid={`inc-${label}`}><Plus className="h-4 w-4" /></button>
    </div>
  );
}

/** Turn the owner's areas into spots for the 3D picture. Numbers here are only for counting, not real unit numbers. */
function previewSpots(areas: SpaceArea[], held: Record<string, number>) {
  let n = 0; const taken = new Set<number>();
  const spots = areas.map((a) => {
    const slots = Array.from({ length: Math.max(1, a.units) }, () => n++);
    slots.slice(0, held[a.id] ?? 0).forEach((x) => taken.add(x));
    return { id: a.id, active: a.active, price: a.price, size: a.size ?? { w: 0, h: 0, d: 0 }, slots };
  });
  return { spots, taken };
}

interface Props {
  place: VenueType; areas: SpaceArea[]; onArea: (id: string, patch: Partial<SpaceArea>) => void;
  /** for the approximate local amount under the price */
  country?: string;
  style: ShopStyle; onStyle?: (s: ShopStyle) => void;
  /** the name on the 3D sign */
  sign: string; shopKey: string;
  /** units already rented or requested, by spot */
  held?: Record<string, number>;
  /** facts shown on the spaces in 3D */
  info?: WalkInInfo;
  /** more settings for the chosen spot */
  more?: (id: string) => React.ReactNode;
  /** below the settings of the chosen spot */
  children?: React.ReactNode;
}

export function SpaceEditor({ place, areas, onArea, country, style, onStyle, sign, shopKey, held = {}, info, more, children }: Props) {
  const [selected, setSelectedRaw] = useUrlParam("spot", WALKIN);
  const [viewParam, setView] = useUrlParam("view", WALKIN);
  const in3d = WALKIN && viewParam === "3d";
  const [tapped, setTapped] = useState<SpaceId | null>(null);
  const picture = useRef<HTMLDivElement>(null);
  const narrow = useIsNarrow();
  const sheet = WALKIN && narrow;
  const drawn = areas.filter((a) => !spotsOf(place).find((x) => x.id === a.id)?.extra);
  const extras = areas.filter((a) => !drawn.includes(a));

  const setSelected = (id: string | null) => {
    if (WALKIN && !id && selected) window.setTimeout(() => document.querySelector<HTMLElement>(`[data-testid="area-row-${selected}"]`)?.focus({ preventScroll: true }), 0);
    setSelectedRaw(id);
    if (!id) return;
    if (sheet) window.setTimeout(() => {
      picture.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.querySelector<HTMLElement>("[data-testid=area-panel] h2")?.focus({ preventScroll: true });
    }, 60);
    // On phones the settings panel sits below the picture and list, so bring it into view when an area is chosen.
    else if (window.innerWidth < 1024) window.setTimeout(() => document.querySelector("[data-testid=area-panel]")?.scrollIntoView({ behavior: "smooth", block: "start" }), 350);
  };
  // Opened from a link, a reload or a language change with a space already chosen: keep the picture above the sheet.
  useEffect(() => {
    if (!sheet || !selected) return;
    const id = window.setTimeout(() => picture.current?.scrollIntoView({ behavior: "instant", block: "start" }), 400);
    return () => window.clearTimeout(id);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [sheet]);
  useEffect(() => {
    if (!WALKIN || !selected) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setSelected(null); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });

  const ids = selected ? spacesOfSpot(place, selected) : [];
  const openSpace = tapped && ids.includes(tapped) ? tapped : ids[0];
  const heldKey = JSON.stringify(held);
  const shop3d = useMemo(() => {
    const { spots, taken } = previewSpots(areas, JSON.parse(heldKey));
    return walkInOf({ id: shopKey, name: sign, place, style, spots, held: taken, tr: t, taken: t("A maker"), numbered: true });
  }, [areas, heldKey, shopKey, sign, place, style]);

  const a = areas.find((x) => x.id === selected), h = spotsOf(place).find((x) => x.id === selected);
  const row = (x: SpaceArea) => {
    const n = areas.indexOf(x) + 1, only = in3d && !spacesOfSpot(place, x.id).length;
    const body = (
      <>
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${x.active ? "bg-primary" : "bg-foreground/70"}`}>{n}</span>
        <span className="min-w-0 flex-1"><b className="block truncate">{t(x.label)}</b><span className="text-xs text-muted-foreground">{x.active ? t("{units} × {amount}/mo", { units: x.units, amount: eur(x.price) }) : t("Not offered")}{only ? ` · ${t("In the drawing only")}` : ""}</span></span>
      </>
    );
    const box = `flex items-center gap-3 rounded-2xl border text-start text-sm transition ${selected === x.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`;
    if (!WALKIN) return <button key={x.id} type="button" onClick={() => setSelected(x.id)} data-testid={`area-row-${x.id}`} className={`${box} p-3`}>{body}</button>;
    return (
      <div key={x.id} className={`${box} pe-3`}>
        <button type="button" aria-pressed={selected === x.id} onClick={() => setSelected(x.id)} data-testid={`area-row-${x.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-3 text-start focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30">{body}</button>
        <button type="button" role="switch" aria-checked={x.active} aria-label={t("Offer this area") + `: ${t(x.label)}`} disabled={!!held[x.id]} onClick={() => onArea(x.id, { active: !x.active })} data-testid={`switch-${x.id}`}
          className="shrink-0 rounded-full py-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 disabled:opacity-50"><Knob on={x.active} /></button>
      </div>
    );
  };

  const panel = a && h && (
    <motion.div key={a.id} initial={{ opacity: 0, x: sheet ? 0 : 20, y: sheet ? 40 : 0 }} animate={{ opacity: 1, x: 0, y: 0 }} exit={{ opacity: 0, x: sheet ? 0 : -20 }}
      className={sheet ? "fixed inset-x-0 bottom-0 z-50 max-h-[52vh] overflow-y-auto overscroll-contain rounded-t-[2rem] border-t border-border bg-card p-5 pb-8 shadow-[0_-20px_50px_-20px_rgba(0,0,0,.35)]" : "scroll-mt-24 rounded-[2rem] border border-border bg-card p-6"} data-testid="area-panel">
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-primary">{t("Display area")}{WALKIN ? ` ${areas.indexOf(a) + 1}` : ""}</p><h2 tabIndex={-1} className="font-display text-xl font-bold outline-none">{t(a.label)}</h2></div>
        <button type="button" aria-label={t("Close")} onClick={() => setSelected(null)} className={`grid place-items-center rounded-full hover:bg-muted ${WALKIN ? "h-11 w-11 shrink-0" : "h-8 w-8"}`} data-testid="area-close"><X className="h-4 w-4" /></button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t(h.hint)}</p>
      {WALKIN && (ids.length
        ? !(in3d && h.extra) && <button type="button" onClick={() => setView(in3d ? null : "3d")} data-testid="button-swap-view" className="mt-4 min-h-11 w-full rounded-full bg-foreground px-4 py-2.5 text-sm font-semibold text-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40">{in3d ? t("Show it in the drawing") : t("Stand in front of it in 3D")}</button>
        : in3d && <p className="mt-4 rounded-2xl bg-muted/60 px-4 py-3 text-sm" data-testid="only-drawing">{t("This spot is only in the drawing. The 3D shop has nothing like it yet.")}</p>)}
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">{t("Size")}</dt><dd className="font-medium">{t(a.dims)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t("Status")}</dt><dd className={`font-medium ${a.active ? "text-primary" : ""}`} data-testid="area-status">{a.active ? t("Available to rent") : t("Not offered")}</dd></div>
      </dl>
      <button type="button" onClick={() => onArea(a.id, { active: !a.active })} aria-pressed={a.active} disabled={!!held[a.id]} data-testid="toggle-area"
        className={`mt-4 flex w-full items-center justify-between rounded-2xl border-2 px-4 py-3 text-sm font-semibold transition disabled:opacity-60 ${a.active ? "border-primary bg-primary/5" : "border-border"}`}>
        {a.active ? t("Offered on InRaf") : t("Offer this area")}<Knob on={a.active} />
      </button>
      {!!held[a.id] && <p className="mt-2 text-xs text-muted-foreground" data-testid="area-held">{t("{count} unit is rented or requested, so this space stays on.", { count: held[a.id]! }, "{count} units are rented or requested, so this space stays on.")}</p>}
      <div className={`mt-4 space-y-4 ${a.active ? "" : "pointer-events-none opacity-40"}`} inert={WALKIN && !a.active ? true : undefined}>
        <div className="flex items-center justify-between"><span className="text-sm">{t("Units available")}</span><Stepper label={msg("units")} value={a.units} set={(n) => onArea(a.id, { units: n })} min={Math.max(1, held[a.id] ?? 0)} max={40} /></div>
        <Field label={t("Monthly price per unit (EUR)")} hint={country && localApprox(a.price, country) ? t("{amount} a month", { amount: localApprox(a.price, country) }) : t("Set your own price. This is a suggestion.")}>
          <input type="number" min={1} max={5000} value={a.price || ""} onChange={(e) => onArea(a.id, { price: Math.min(5000, num(e.target.value)) })} className={inputCls} data-testid="input-area-price" />
        </Field>
        {WALKIN && <SizeFields size={a.size ?? suggestedSize(place, a.id)} onChange={(size) => onArea(a.id, { size })} />}
        <p className="rounded-2xl bg-muted/60 px-4 py-3 text-sm">{tj("This area: {amount} a month if every unit is rented.", { amount: <b data-testid="area-total">{eur(a.units * a.price)}</b> })}</p>
      </div>
      {a.active && more?.(a.id)}
    </motion.div>
  );

  return (
    <div>
      {WALKIN && <div className="mb-5 flex justify-center"><Segmented value={in3d ? "3d" : "drawing"} options={[{ id: "drawing", label: t("Drawing") }, { id: "3d", label: t("Walk around in 3D") }]} onChange={(v) => setView(v === "3d" ? "3d" : null)} /></div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0">
          <div ref={picture} className="relative scroll-mt-[4.5rem] overflow-hidden rounded-[2rem] border border-border bg-muted" data-testid="space-picture">
            {in3d
              ? <ShopWalkIn slim role="owner" lang={getLocale() as Lang} shop={shop3d} info={info} openSpace={openSpace}
                  onSpaceOpened={(s) => { const id = spotOfSpace(place, s); setTapped(s); if (id && id !== selected) setSelected(id); }} />
              : <SceneInteractive venue={place} selected={selected} active={Object.fromEntries(areas.map((x) => [x.id, x.active]))} onSelect={setSelected} />}
            {selected && <button type="button" onClick={() => setSelected(null)} className="absolute start-3 top-3 inline-flex items-center gap-1 rounded-full bg-background/90 px-3 py-1.5 text-xs font-semibold shadow backdrop-blur" data-testid="button-zoom-out"><ArrowLeft className="h-3.5 w-3.5" /> {t("Whole space")}</button>}
          </div>
          {in3d && onStyle && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm"><span className="text-muted-foreground">{t("Your country")}</span><CountryPills value={style} onChange={onStyle} label={t("Your country")} /></div>}
          <p className="mt-3 text-center text-sm text-muted-foreground">{in3d
            ? t("A model shop in your country's style, not your real shop. The products are samples. Tap a numbered spot to stand in front of it.")
            : t("{scene}. Tap a numbered spot to zoom in and set it up. A drawing, not your shop: your own photos come later.", { scene: t(sceneTitle(place)) })}</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">{drawn.map(row)}</div>
          {extras.length > 0 && <><h2 className="font-display mt-6 text-lg font-bold">{t("More spaces in the 3D shop")}</h2><div className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="extra-areas">{extras.map(row)}</div></>}
        </div>
        <div className="space-y-4">
          {sheet
            ? createPortal(<AnimatePresence>{panel}</AnimatePresence>, document.body)
            : (
              <AnimatePresence mode="wait">
                {panel || (
                  <motion.div key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="rounded-[2rem] border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                    {t("Tap a display area in the picture to set its units, price and availability.")}
                  </motion.div>
                )}
              </AnimatePresence>
            )}
          {children}
        </div>
      </div>
    </div>
  );
}

const Knob = ({ on }: { on: boolean }) => <span className={`relative block h-6 w-11 rounded-full transition ${on ? "bg-primary" : WALKIN ? "bg-foreground/25" : "bg-muted"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "start-[22px]" : "start-0.5"}`} /></span>;

function SizeFields({ size, onChange }: { size: { w: number; h: number; d: number }; onChange: (s: { w: number; h: number; d: number }) => void }) {
  return (
    <fieldset data-testid="size-fields">
      <legend className="text-sm font-medium">{t("Size of one unit (cm)")}</legend>
      <div className="mt-1.5 grid grid-cols-3 gap-2">
        {([["w", msg("Width")], ["d", msg("Depth")], ["h", msg("Height")]] as const).map(([k, l]) => (
          <label key={k} className="text-xs text-muted-foreground">{t(l)}<input type="number" min={5} max={1000} value={size[k] || ""} onChange={(e) => onChange({ ...size, [k]: Math.min(1000, num(e.target.value)) })} className={`${inputCls} mt-1 text-foreground`} data-testid={`input-size-${k}`} /></label>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">{t("Measure one unit and correct these if needed. Makers see this size and it goes into the contract.")}</p>
    </fieldset>
  );
}
export const sizeOk = (s?: { w: number; h: number; d: number }) => !s || [s.w, s.h, s.d].every((x) => x >= 5 && x <= 1000);
