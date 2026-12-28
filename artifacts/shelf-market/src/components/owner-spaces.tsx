/** The owner's own page: the same editor as in the owner steps, saved as they go, and the list makers see. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { SpaceEditor, sizeOk } from "@/components/space-editor";
import { SpaceList } from "@/components/walkin-bits";
import { GhostButton, PrimaryButton } from "@/components/shell";
import { Card, ErrorNote, Field, Modal, Notice, inputCls } from "@/components/kit";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import { useStore } from "@/lib/store";
import { placeOf } from "@/lib/opportunities";
import { spotsOf, suggestedSize } from "@/lib/spots";
import { buildSpots, heldSlots, type SpotInput } from "@/lib/units";
import { groupsOf, styleForCountry, styleOf } from "@/lib/walkin-shop";
import { eur } from "@/lib/util";
import { SpotFactsForm } from "@/components/trust-bits";
import { rentalsIn3d, walkInInfo } from "@/lib/trust-facts";
import type { Shop, ShopSpot, ShopStyle, SpaceArea } from "@/lib/types";
import { t, tm } from "@/i18n";

const areasOf = (shop: Shop): SpaceArea[] => spotsOf(placeOf(shop)).map((h) => {
  const s = shop.spaces?.find((x) => x.id === h.id);
  return { id: h.id, label: h.label, kind: h.kind, dims: h.dims, mode: "rent", units: s?.slots.length ?? h.units, price: s?.price ?? h.price, active: s?.active ?? false, size: s?.size ?? suggestedSize(placeOf(shop), h.id) };
});
type Status = "idle" | "saving" | "saved" | "error";

export function OwnerSpaces({ shop, name, onName }: { shop: Shop; name: string; onName: (v: string) => void }) {
  const st = useStore();
  const place = placeOf(shop);
  const [areas, setAreas] = useState(() => areasOf(shop));
  const [style, setStyle] = useState<ShopStyle>(() => styleOf(shop));
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const held = heldSlots(st, shop.id);
  const heldBy = Object.fromEntries((shop.spaces ?? []).map((s) => [s.id, s.slots.filter((x) => held.has(x)).length]));

  const bad = areas.find((a) => a.active && (!(a.price > 0) || !sizeOk(a.size)));
  const problem = bad ? t("Check the price and size of “{space}”. It isn't saved yet.", { space: t(bad.label) }) : !name.trim() ? t("Add your shop's name. It isn't saved yet.") : null;
  const input = (list: SpaceArea[]): SpotInput[] => list.map((a) => ({ id: a.id, active: a.active, units: a.units, price: a.price > 0 ? a.price : 1, size: sizeOk(a.size) ? a.size : undefined }));

  // Save a moment after the last change, one save at a time; the newest values always win.
  const latest = useRef({ areas, style, name, problem, setUp: !!shop.spaces });
  latest.current = { areas, style, name, problem, setUp: !!shop.spaces };
  const timer = useRef(0), dirty = useRef(false), running = useRef(false), alive = useRef(true);
  const save = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (running.current || !dirty.current || latest.current.problem) return;
    running.current = true; dirty.current = false;
    if (alive.current) setStatus("saving");
    const l = latest.current;
    const send = () => actions.updateSpaces(shop.id, { name: l.name.trim(), style: l.style, ...(l.setUp || l.areas.some((a) => a.active) ? { spaces: input(l.areas) } : {}) });
    let r = await send();
    for (let i = 0; i < 5 && !r.ok && r.error.startsWith("Another action"); i++) { await new Promise((f) => window.setTimeout(f, 400)); r = await send(); }
    running.current = false;
    if (alive.current) { setStatus(r.ok ? "saved" : "error"); setError(r.ok ? null : tm(r.error)); }
    if (dirty.current) void save();
  }, [shop.id]);
  const changed = () => { dirty.current = true; setStatus("saving"); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void save(), 800); };
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; void save(); };
  }, [save]);

  // The same rules the server uses, so this list and the estimate are what makers will get.
  const heldKey = [...held].join();
  const good = useRef<ShopSpot[]>([]);
  const preview = useMemo(() => {
    try { good.current = buildSpots(place, input(areas), { prev: shop.spaces, held, fail: (m) => { throw new Error(m); } }); } catch { /* keep the last list that was right */ }
    return good.current;
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [areas, place, shop.spaces, heldKey]);
  const on = preview.filter((x) => x.active), units = on.reduce((a, x) => a + x.slots.length, 0), rent = on.reduce((a, x) => a + x.slots.length * x.price, 0);
  const free = groupsOf(place, preview, held).reduce((a, g) => a + g.free.length, 0);

  if (!shop.spaces && held.size) return <Notice tone="info" testId="notice-spaces-later">{t("Your shelves are rented or requested. You can set up your space here when those end.")}</Notice>;
  return (
    <section data-testid="owner-spaces">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">{t("Change what you offer and your prices. Makers see it straight away.")}</p>
        <div className="flex items-center gap-3">
          <span role="status" className={`text-sm font-semibold ${status === "error" || problem ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`} data-testid="save-status" data-status={problem ? "invalid" : status}>
            {problem ?? (status === "saved" ? `✓ ${t("Saved")}` : status === "saving" ? t("Saving…") : status === "error" ? t("Not saved") : "")}
          </span>
          <Link href={`/explore/${shop.id}`} className="inline-flex min-h-11 items-center rounded-full border border-border px-4 py-2 text-sm font-semibold hover:border-primary/40" data-testid="link-as-makers">{t("See it as makers will")}</Link>
        </div>
      </div>
      {status === "error" && <div className="mt-3 flex flex-wrap items-center gap-3"><ErrorNote error={error} /><button type="button" className="min-h-11 text-sm font-semibold underline" onClick={() => { dirty.current = true; void save(); }} data-testid="button-save-again">{t("Try again")}</button></div>}
      {!shop.spaces && <div className="mt-4"><Notice tone="info" testId="notice-first-setup">{t("Your shop has one rent for every shelf today. When you switch on the first space here, this list replaces those shelves.")}</Notice></div>}
      <div className="mt-6">
        <SpaceEditor place={place} areas={areas} country={shop.country} style={style} sign={name.trim() || shop.name} shopKey={shop.id} held={heldBy} more={(id) => <SpotFactsForm key={id} shop={shop} spot={id} />}
          info={walkInInfo({ shop, place, spots: preview, rentals: rentalsIn3d(st, shop, place, preview, held, "owner") })}
          onStyle={styleForCountry(shop.country) ? undefined : (v) => { setStyle(v); changed(); }}
          onArea={(id, p) => { setAreas((l) => l.map((a) => (a.id === id ? { ...a, ...p } : a))); changed(); }}>
          <Card className="!bg-muted/60" testId="owner-estimate">
            <p className="font-display text-lg font-bold">{t("Your estimate")}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t("{count} of {total} display areas", { count: on.length, total: areas.length })} · {t("{count} unit", { count: units }, "{count} units")}</p>
            <p className="mt-3 text-sm">{t("Rent if every unit is rented")}</p>
            <p className="font-display text-3xl font-extrabold" data-testid="estimate-rent" data-units={units}>{eur(rent)}</p>
            <p className="text-sm text-muted-foreground">{t("per month")}</p>
            <p className="mt-3 text-xs text-muted-foreground">{t("An estimate from your own prices, not a promise of earnings. Rent depends on makers choosing your space; sales depend on shoppers.")}</p>
          </Card>
        </SpaceEditor>
      </div>
      <div className="mt-8 max-w-md"><Field label={t("Name on the sign")}><input value={name} maxLength={80} onChange={(e) => { onName(e.target.value); changed(); }} className={inputCls} data-testid="input-sign" /></Field></div>
      <h2 className="font-display mt-10 text-3xl font-bold md:text-4xl">{t("What makers see")}</h2>
      <p className="mt-1 text-muted-foreground">{t("This list changes as you switch spaces on and off.")}</p>
      {!shop.spaces && !units
        ? null
        : <><p className="mt-3 font-semibold" data-testid="makers-see-count" data-count={free}>{t("{count} space to rent", { count: free }, "{count} spaces to rent")}</p><div className="mt-3"><SpaceList place={place} spots={preview} held={held} /></div></>}
    </section>
  );
}

/** Closing hides the shop; nothing is deleted, and it can be opened again. */
export function CloseShop({ shop }: { shop: Shop }) {
  const [ask, setAsk] = useState(false);
  const { act, error, pending, clearError } = useAct();
  if (shop.closedAt) return null;
  return (
    <>
      <button type="button" onClick={() => { clearError(); setAsk(true); }} className="min-h-11 text-sm text-muted-foreground underline" data-testid="button-close-shop">{t("Close this shop")}</button>
      <Modal open={ask} onClose={() => setAsk(false)} title={t("Close {name}?", { name: shop.name })}>
        <p className="text-sm text-muted-foreground">{t("It will no longer be listed.")}</p>
        <ErrorNote error={error} />
        <div className="mt-6 flex flex-col gap-2">
          <PrimaryButton autoFocus onClick={() => setAsk(false)} data-testid="button-keep-shop">{t("Keep it")}</PrimaryButton>
          <GhostButton disabled={pending} onClick={() => void act(() => actions.closeShop(shop.id)).then((r) => { if (r.ok) { setAsk(false); window.scrollTo({ top: 0, behavior: "smooth" }); } })} data-testid="button-confirm-close">{t("Yes, close it")}</GhostButton>
        </div>
      </Modal>
    </>
  );
}
export function ClosedNotice({ shop }: { shop: Shop }) {
  const { act, error, pending } = useAct();
  if (!shop.closedAt) return null;
  return (
    <Notice tone="warn" testId="notice-closed">
      {t("{name} is closed.", { name: shop.name })}{" "}
      <button type="button" disabled={pending} onClick={() => void act(() => actions.reopenShop(shop.id))} className="font-semibold underline" data-testid="button-undo-close">{t("Undo")}</button>
      <ErrorNote error={error} />
    </Notice>
  );
}
