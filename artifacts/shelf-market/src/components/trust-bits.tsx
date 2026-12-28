/** Trust between a shop and a maker: the facts on both sides, the shelf's condition, certificates, checks and reviews. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Box, Camera, CheckCircle2, Circle, CircleAlert, Minus, Star } from "lucide-react";
import { Card, ErrorNote, Field, Pill, SmallButton, inputCls } from "@/components/kit";
import { GhostButton, PrimaryButton } from "@/components/shell";
import { shrinkPicture } from "@/components/application-fields";
import { useAct } from "@/hooks/use-act";
import { useToast } from "@/hooks/use-toast";
import { actions } from "@/lib/actions";
import { LIVE, apiRequest, useStore } from "@/lib/store";
import { contractStatus, executedVersion } from "@/lib/selectors";
import { holderOf } from "@/lib/ops";
import { placeOf } from "@/lib/opportunities";
import { styleOf, walkInOf } from "@/lib/walkin-shop";
import { CERT_KINDS, CONDITIONS, HOW_OFTEN, SHOP_CHECKS, WHO, canReview, makerRecord, shopRecord } from "@/lib/trust";
import { rentalFacts, spaceOfSlot, walkInInfo, type Mark, type SpaceFacts } from "@/lib/trust-facts";
import { WALKIN } from "@/lib/walkin-on";
import { ShopWalkIn, type Lang } from "@/walkin/ShopWalkIn";
import { fmtDate, today } from "@/lib/util";
import type { Contract, HandoverPhase, Shop, ShopTrust, SpotFacts } from "@/lib/types";
import { getLocale, t, tm } from "@/i18n";

const ICON: Record<Mark, typeof Star> = { ok: CheckCircle2, said: Circle, none: Minus, bad: CircleAlert };
const TONE: Record<Mark, string> = { ok: "text-emerald-700 dark:text-emerald-400", said: "text-muted-foreground", none: "text-muted-foreground", bad: "text-destructive" };

/** The same facts as in the 3D shop, as a plain list. */
export function FactList({ facts, first }: { facts: Pick<SpaceFacts, "sections" | "time" | "key">; first?: number }) {
  const list = first ? facts.sections.slice(0, first) : facts.sections;
  return (
    <div className="space-y-5" data-testid="fact-list">
      {facts.time && (
        <div data-testid="fact-time">
          <p className="flex justify-between gap-3 text-sm font-semibold"><span>{facts.time.from}</span><span>{facts.time.to}</span></p>
          <div className="my-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${facts.time.part * 100}%` }} /></div>
          <p className="text-sm text-muted-foreground">{facts.time.text}</p>
        </div>
      )}
      {list.map((g) => (
        <section key={g.title}>
          <h3 className="font-semibold">{g.title}</h3>
          <dl className="mt-1 divide-y divide-border">
            {g.rows.map((r, i) => { const I = ICON[r.is]; return (
              <div key={i} className="flex gap-3 py-2 text-sm">
                <I className={`mt-0.5 h-4 w-4 shrink-0 ${TONE[r.is]}`} aria-hidden />
                <div className="min-w-0 flex-1"><dt className="text-muted-foreground">{r.k}</dt><dd className="font-medium [overflow-wrap:anywhere]">{r.v}{r.note && <span className={`block text-xs font-normal ${TONE[r.is]}`}>{r.note}</span>}</dd></div>
              </div>
            ); })}
          </dl>
        </section>
      ))}
      {facts.key && <p className="text-xs text-muted-foreground">{facts.key}</p>}
    </div>
  );
}

const Tick = ({ on, set, label, id }: { on: boolean; set: (v: boolean) => void; label: string; id: string }) => (
  <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="h-5 w-5 accent-[hsl(var(--primary))]" data-testid={id} />{label}</label>
);
const Choice = ({ value, set, list, id }: { value?: string; set: (v: string) => void; list: readonly { id: string; label: string }[]; id: string }) => (
  <select value={value ?? ""} onChange={(e) => set(e.target.value)} className={inputCls} data-testid={id}><option value="">{t("Not given yet")}</option>{list.map((x) => <option key={x.id} value={x.id}>{t(x.label)}</option>)}</select>
);

/** The owner's side: what a maker wants to know before paying rent. */
export function ShopTrustForm({ shop }: { shop: Shop }) {
  const [f, setF] = useState<ShopTrust>(() => { const { spots: _s, ...r } = shop.trust ?? {}; return r; });
  const [traffic, setTraffic] = useState(shop.listing.footTraffic ? String(shop.listing.footTraffic) : ""), [sellsWell, setSellsWell] = useState(shop.listing.sellsWell);
  const { act, error, pending } = useAct();
  const set = (p: Partial<ShopTrust>) => setF((x) => ({ ...x, ...p }));
  const lic = (p: Partial<NonNullable<ShopTrust["license"]>>) => set({ license: { number: "", ...f.license, ...p } });
  const line = (k: "busy" | "customers" | "sells", label: string, hint: string) => <Field label={label} hint={hint}><input value={f[k] ?? ""} maxLength={k === "busy" ? 120 : 160} onChange={(e) => set({ [k]: e.target.value })} className={inputCls} data-testid={`input-${k}`} /></Field>;
  return (
    <Card className="space-y-4" testId="card-shop-trust">
      <div>
        <p className="font-display text-lg font-bold">{t("Help makers trust your shop")}</p>
        <p className="text-sm text-muted-foreground">{t("Makers see this inside your 3D shop, marked as said by you. InRaf adds a green tick to what it has checked.")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Trade licence number")}><input value={f.license?.number ?? ""} maxLength={60} onChange={(e) => lic({ number: e.target.value })} className={inputCls} data-testid="input-license" /></Field>
        <Field label={t("Issued by")}><input value={f.license?.issuer ?? ""} maxLength={80} onChange={(e) => lic({ issuer: e.target.value })} className={inputCls} data-testid="input-license-issuer" /></Field>
        <Field label={t("Valid until")}><input type="date" value={f.license?.until ?? ""} onChange={(e) => lic({ until: e.target.value })} className={inputCls} data-testid="input-license-until" /></Field>
        <Field label={t("Shoppers a day (your best guess)")}><input type="number" min={0} max={100000} value={traffic} onChange={(e) => setTraffic(e.target.value)} className={inputCls} data-testid="input-traffic" /></Field>
        <Field label={t("What sells well here")}><input value={sellsWell} maxLength={160} onChange={(e) => setSellsWell(e.target.value)} className={inputCls} data-testid="input-sells-well" /></Field>
        {line("busy", t("Busiest times"), t("For example: weekdays 8:00–10:00, Saturday mornings"))}
        {line("customers", t("Typical customers"), t("For example: neighbours, office workers, tourists in summer"))}
        {line("sells", t("What your shop sells itself"), t("So makers can avoid competing with you"))}
        <Field label={t("Who takes the customer's payment")}><Choice value={f.payment} set={(v) => set({ payment: v as ShopTrust["payment"] })} list={WHO} id="select-payment" /></Field>
        <Field label={t("Who refills the shelf")}><Choice value={f.restock} set={(v) => set({ restock: v as ShopTrust["restock"] })} list={WHO} id="select-restock" /></Field>
        <Field label={t("The shop shares your sales")}><Choice value={f.reports} set={(v) => set({ reports: v as ShopTrust["reports"] })} list={HOW_OFTEN} id="select-reports" /></Field>
      </div>
      <Tick on={!!f.trial} set={(trial) => set({ trial })} label={t("Let a maker's first rental be just 1 month")} id="check-trial" />
      <Tick on={!!f.showRegistration} set={(showRegistration) => set({ showRegistration })} label={t("Show my registration and licence numbers to everyone. If off, only makers who ask for a shelf see them.")} id="check-show-registration" />
      <ErrorNote error={error && tm(error)} />
      <PrimaryButton disabled={pending} onClick={() => void act(() => actions.updateShopTrust(shop.id, { ...f, footTraffic: Math.round(Number(traffic) || 0), sellsWell }), t("Saved"))} data-testid="button-save-trust">{t("Save")}</PrimaryButton>
    </Card>
  );
}

/** One space: a real photo and what it has. Sits in the settings of the chosen space, next to the 3D shop. */
export function SpotFactsForm({ shop, spot }: { shop: Shop; spot: string }) {
  const saved = shop.trust?.spots?.[spot];
  const [f, setF] = useState<SpotFacts>(saved ?? {});
  const [bad, setBad] = useState<string | null>(null);
  const { act, error, pending } = useAct();
  const file = useRef<HTMLInputElement>(null);
  const save = (n: SpotFacts) => { setF(n); setBad(null); void act(() => actions.setSpotFacts(shop.id, spot, n), t("Saved")); };
  const add = async (x?: File) => {
    if (file.current) file.current.value = "";
    if (!x) return;
    const url = URL.createObjectURL(x);
    try { save({ ...f, photo: await shrinkPicture(url, 380_000), takenOn: today() }); } catch (e) { setBad((e as Error).message); } finally { URL.revokeObjectURL(url); }
  };
  return (
    <fieldset className="mt-5 border-t border-border pt-4" disabled={pending} data-testid={`spot-facts-${spot}`}>
      <legend className="sr-only">{t("The real space")}</legend>
      <p className="font-semibold">{t("The real space")}</p>
      <p className="text-xs text-muted-foreground">{t("The 3D shop is a model. A real photo shows makers what they are renting.")}</p>
      {f.photo && <img src={f.photo} alt={t("The real space")} className="mt-3 max-h-48 w-full rounded-2xl object-cover" data-testid="spot-photo" />}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <GhostButton onClick={() => file.current?.click()} data-testid="button-spot-photo"><Camera className="h-4 w-4" />{f.photo ? t("Change the photo") : t("Add a real photo")}</GhostButton>
        {f.photo && <button type="button" className="min-h-11 px-2 text-sm underline" onClick={() => save({ ...f, photo: undefined, takenOn: undefined })}>{t("Remove")}</button>}
      </div>
      {f.photo && <label className="mt-2 block text-xs text-muted-foreground">{t("Photo taken on")}<input type="date" max={today()} value={f.takenOn ?? ""} onChange={(e) => e.target.value && save({ ...f, takenOn: e.target.value })} className={`${inputCls} mt-1`} data-testid="input-spot-date" /></label>}
      <Tick on={!!f.light} set={(light) => save({ ...f, light })} label={t("Has its own light")} id="spot-light" />
      <Tick on={!!f.socket} set={(socket) => save({ ...f, socket })} label={t("Has a power socket")} id="spot-socket" />
      <Tick on={!!f.locks} set={(locks) => save({ ...f, locks })} label={t("Can be locked")} id="spot-locks" />
      <ErrorNote error={(bad ?? error) && tm((bad ?? error)!)} />
      <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => void add(e.target.files?.[0])} data-testid="input-spot-file" />
    </fieldset>
  );
}

/** InRaf's own checks on a shop. Each one shows makers a green tick with today's date. */
export function ShopChecks({ shop }: { shop: Shop }) {
  const { act, error, pending } = useAct();
  return (
    <div className="w-full border-t border-border pt-3" data-testid={`checks-${shop.id}`}>
      <p className="text-xs text-muted-foreground">{t("Tick only what you checked yourself. Makers see the date.")}</p>
      <div className="mt-1 flex flex-wrap gap-x-5">
        {SHOP_CHECKS.map((c) => { const on = shop.checks?.[c.id]; return (
          <label key={c.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={!!on} disabled={pending} onChange={(e) => void act(() => actions.setShopCheck(shop.id, c.id, e.target.checked), t("Saved"))} className="h-5 w-5 accent-[hsl(var(--primary))]" data-testid={`check-${c.id}-${shop.id}`} />{t(c.label)}{on && <span className="text-xs text-muted-foreground">{fmtDate(on.at)}</span>}</label>
        ); })}
      </div>
      {shop.trust?.license && <p className="text-xs text-muted-foreground">{t("Trade licence")}: {[shop.trust.license.number, shop.trust.license.issuer, shop.trust.license.until && fmtDate(shop.trust.license.until)].filter(Boolean).join(" · ")}</p>}
      <ErrorNote error={error && tm(error)} />
    </div>
  );
}

interface Pic { product: string; url: string; kind: "product" | "certificate" | "start" | "end"; at: string }
export function usePictures(id: string, version: unknown) {
  const [pics, setPics] = useState<Pic[]>([]);
  useEffect(() => {
    if (!LIVE) return;
    let on = true;
    void apiRequest<{ pictures?: Pic[] }>(`/requests/${id}/pictures`).then((r) => { if (on && r.pictures) setPics(r.pictures); }).catch(() => undefined);
    return () => { on = false; };
  }, [id, version]);
  return pics;
}

/** The rental on its shelf: who owns it, who rents it, until when, and what is proven. For its two sides and InRaf. */
export function RentalTrust({ c, side }: { c: Contract; side: "owner" | "holder" | "admin" }) {
  const st = useStore();
  const [open, setOpen] = useState(false), [all, setAll] = useState(false);
  const shop = st.shops.find((s) => s.id === c.shopId), holder = holderOf(st, c.holderId), slot = st.tokens.find((x) => x.id === c.tokenId)?.slot;
  const pics = usePictures(c.id, JSON.stringify(c.handovers));
  const facts = useMemo(() => shop && rentalFacts(st, c, shop, holder, side, holder.record ?? makerRecord(st, holder.id)), [st, c, shop, holder, side]);
  if (!shop || !facts) return null;
  const place = placeOf(shop), space = WALKIN && shop.spaces && slot !== undefined ? spaceOfSlot(place, shop.spaces, slot) : undefined;
  const products = pics.filter((p) => p.kind === "product").map((p) => ({ name: p.product, price: c.application?.products?.find((x) => x.name === p.product)?.price, image: p.url }));
  const three = space && walkInOf({ id: `${shop.id}-${c.id}`, name: shop.name, place, style: styleOf(shop), spots: shop.spaces!, held: new Set(), tr: t, taken: "" });
  if (three) { three.only = [space]; three.spaces[space] = { forRent: true, tenant: { brand: facts.who!.title, products } }; }
  return (
    <Card testId="card-rental-trust">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-bold">{t("Your rental on the shelf")}</h2>
        {three && <GhostButton onClick={() => setOpen(!open)} data-testid="button-rental-3d"><Box className="h-4 w-4" />{open ? t("Close the 3D shop") : t("See it in the 3D shop")}</GhostButton>}
      </div>
      {open && three && <div className="mt-4"><ShopWalkIn key={`${products.length}`} role="renter" lang={getLocale() as Lang} startInside={place !== "street"} openSpace={space} shop={three} info={walkInInfo({ shop, place, spots: shop.spaces!, record: shop.record ?? shopRecord(st, shop), rentals: [{ space, facts }] })} />
        <p className="mt-2 text-xs text-muted-foreground">{t("A model shop, not the real one. The size, names and dates are the real ones from this rental.")}</p></div>}
      <div className="mt-4"><FactList facts={facts} first={all ? undefined : 1} /></div>
      <button type="button" className="mt-3 min-h-11 text-sm font-semibold underline" onClick={() => setAll(!all)} data-testid="button-all-facts">{all ? t("Show less") : t("Show rent, certificates and records")}</button>
      {side === "admin" && c.application?.products?.some((p) => p.certificate) && <CertificateChecks c={c} />}
    </Card>
  );
}

function CertificateChecks({ c }: { c: Contract }) {
  const { act, error, pending } = useAct();
  return (
    <div className="mt-3 border-t border-border pt-3" data-testid="certificate-checks">
      <p className="text-sm font-semibold">{t("Certificates you checked")}</p>
      {c.application!.products!.map((p, i) => p.certificate && (
        <label key={i} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={!!p.certificate.checked} disabled={pending} onChange={(e) => void act(() => actions.setCertificateCheck(c.id, i, e.target.checked), t("Saved"))} className="h-5 w-5 accent-[hsl(var(--primary))]" data-testid={`check-certificate-${i}`} />{p.name} · {t(CERT_KINDS.find((k) => k.id === p.certificate!.kind)!.label)} · {p.certificate.number}</label>
      ))}
      <ErrorNote error={error && tm(error)} />
    </div>
  );
}

/** Condition and stock count, at the start and the end. One side records, the other confirms. */
export function HandoverCard({ c, side }: { c: Contract; side: "owner" | "holder" | "admin" }) {
  const ex = executedVersion(c), pics = usePictures(c.id, JSON.stringify(c.handovers));
  if (!ex) return null;
  const over = contractStatus(c) !== "active" || ex.snapshot.terms.end <= today();
  return (
    <Card className="space-y-5" testId="card-handover">
      <div><h2 className="font-display text-xl font-bold">{t("Condition of the shelf")}</h2><p className="text-sm text-muted-foreground">{t("Record it together at the start and at the end. It settles most questions about damage or missing products.")}</p></div>
      <Phase c={c} side={side} phase="start" pics={pics.filter((p) => p.kind === "start")} />
      {(over || c.handovers?.end) && c.handovers?.start && <Phase c={c} side={side} phase="end" pics={pics.filter((p) => p.kind === "end")} />}
    </Card>
  );
}
function Phase({ c, side, phase, pics }: { c: Contract; side: "owner" | "holder" | "admin"; phase: HandoverPhase; pics: Pic[] }) {
  const h = c.handovers?.[phase], { act, error, pending } = useAct(), { toast } = useToast();
  const [edit, setEdit] = useState(false), [condition, setCondition] = useState("good"), [units, setUnits] = useState(""), [note, setNote] = useState(""), [why, setWhy] = useState<string | null>(null), [photos, setPhotos] = useState<string[]>([]), [bad, setBad] = useState<string | null>(null);
  const title = phase === "start" ? t("At the start") : t("At the end"), me = side === "admin" ? null : side;
  const form = me && !h?.confirmed && (!h || edit || (h.disputed && h.by === me));
  const add = async (l: FileList | null) => {
    for (const f of [...(l ?? [])].slice(0, 4 - photos.length)) { const url = URL.createObjectURL(f); try { const p = await shrinkPicture(url); setPhotos((x) => [...x, p].slice(0, 4)); setBad(null); } catch (e) { setBad((e as Error).message); } finally { URL.revokeObjectURL(url); } }
  };
  const save = async () => {
    if (units === "") { setBad("Count the products on the shelf (0 or more)."); return; }
    const r = await act(() => actions.recordHandover(c.id, phase, me!, { condition, units: Number(units), note }), t("Saved. The other side can now confirm it."));
    if (!r.ok) return;
    if (LIVE && photos.length) { const up = await apiRequest(`/requests/${c.id}/pictures`, { kind: phase, pictures: photos.map((url) => ({ product: "", url })) }).catch(() => ({ ok: false })); if (!up.ok) toast({ title: t("The record was saved, but the photos weren't."), variant: "destructive" }); }
    setEdit(false); setPhotos([]); setBad(null);
  };
  return (
    <section data-testid={`handover-${phase}`} className="border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{title}</h3><Pill tone={h?.confirmed ? "good" : h?.disputed ? "warn" : "mute"} testId={`handover-status-${phase}`}>{h?.confirmed ? t("Confirmed by both sides") : h?.disputed ? t("Questioned") : h ? t("Waiting for the other side to confirm") : t("Not recorded yet")}</Pill></div>
      {h && !edit && <p className="mt-1 text-sm">{t(CONDITIONS.find((x) => x.id === h.condition)!.label)} · {t("{count} product counted", { count: h.units }, "{count} products counted")} · {fmtDate(h.at)}{h.note && <span className="block text-muted-foreground">{h.note}</span>}{h.disputed && !h.confirmed && <span className="block text-destructive">{h.disputed.note}</span>}</p>}
      {pics.length > 0 && <div className="mt-2 grid grid-cols-4 gap-2">{pics.map((p, i) => <img key={i} src={p.url} alt={title} className="aspect-square w-full rounded-xl border border-border object-cover" />)}</div>}
      {form && (
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Condition")}><select value={condition} onChange={(e) => setCondition(e.target.value)} className={inputCls} data-testid={`select-condition-${phase}`}>{CONDITIONS.map((x) => <option key={x.id} value={x.id}>{t(x.label)}</option>)}</select></Field>
            <Field label={t("Products on the shelf")}><input type="number" min={0} value={units} onChange={(e) => setUnits(e.target.value)} className={inputCls} data-testid={`input-units-${phase}`} /></Field>
          </div>
          <Field label={condition === "good" ? t("Notes (optional)") : t("Describe the marks or damage")}><textarea rows={2} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} data-testid={`input-handover-note-${phase}`} /></Field>
          {LIVE && <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-primary"><Camera className="h-4 w-4" />{photos.length ? t("{count} photo ready", { count: photos.length }, "{count} photos ready") : t("Add photos of the shelf")}<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => void add(e.target.files)} data-testid={`input-handover-photos-${phase}`} /></label>}
          <div><PrimaryButton disabled={pending} onClick={() => void save()} data-testid={`button-save-handover-${phase}`}>{t("Save this record")}</PrimaryButton></div>
        </div>
      )}
      {me && h && !h.confirmed && h.by !== me && (why === null
        ? <div className="mt-3 flex flex-wrap gap-2"><PrimaryButton disabled={pending} onClick={() => void act(() => actions.answerHandover(c.id, phase, me, true), t("Confirmed"))} data-testid={`button-confirm-handover-${phase}`}>{t("Yes, this is right")}</PrimaryButton><GhostButton onClick={() => setWhy("")} data-testid={`button-question-handover-${phase}`}>{t("I see it differently")}</GhostButton></div>
        : <div className="mt-3 space-y-2"><Field label={t("What is different?")}><textarea rows={2} maxLength={400} value={why} onChange={(e) => setWhy(e.target.value)} className={inputCls} data-testid={`input-question-${phase}`} /></Field><SmallButton tone="solid" disabled={pending} onClick={() => void act(() => actions.answerHandover(c.id, phase, me, false, why), t("Sent")).then((r) => { if (r.ok) setWhy(null); })} testId={`button-send-question-${phase}`}>{t("Send")}</SmallButton></div>)}
      {me && h && !h.confirmed && h.by === me && !form && <button type="button" className="mt-2 min-h-11 text-sm underline" onClick={() => { setCondition(h.condition); setUnits(String(h.units)); setNote(h.note ?? ""); setEdit(true); }}>{t("Correct it")}</button>}
      <ErrorNote error={(bad ?? error) && tm((bad ?? error)!)} />
    </section>
  );
}

export function ReviewCard({ c, side }: { c: Contract; side: "owner" | "holder" }) {
  const { act, error, pending } = useAct();
  const [stars, setStars] = useState(0), [text, setText] = useState("");
  const mine = c.reviews?.[side], theirs = c.reviews?.[side === "owner" ? "holder" : "owner"];
  if (!canReview(c) && !mine && !theirs) return null;
  const show = (r: { stars: number; text?: string; at: string }, who: string) => <div className="text-sm"><p className="font-semibold">{who} · {t("{stars} of 5", { stars: r.stars })}</p>{r.text && <p className="mt-1">{r.text}</p>}<p className="text-xs text-muted-foreground">{fmtDate(r.at)}</p></div>;
  return (
    <Card className="space-y-4" testId="card-review">
      <h2 className="font-display text-xl font-bold">{t("Reviews of this rental")}</h2>
      {theirs && show(theirs, side === "owner" ? t("The maker about your shop") : t("The shop about you"))}
      {mine ? show(mine, t("Your review")) : (
        <div className="space-y-3">
          <p className="text-sm">{side === "owner" ? t("How was this maker?") : t("How was this shop?")}</p>
          <div role="radiogroup" aria-label={t("Stars")} className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={t("{stars} of 5", { stars: n })} onClick={() => setStars(n)} className="grid h-11 w-11 place-items-center" data-testid={`star-${n}`}><Star className={`h-7 w-7 ${n <= stars ? "fill-primary text-primary" : "text-muted-foreground"}`} /></button>)}</div>
          <Field label={t("What should others know? (optional)")}><textarea rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} className={inputCls} data-testid="input-review" /></Field>
          <ErrorNote error={error && tm(error)} />
          <PrimaryButton disabled={pending || !stars} onClick={() => void act(() => actions.addReview(c.id, side, { stars, text }), t("Review saved"))} data-testid="button-save-review">{t("Save my review")}</PrimaryButton>
          <p className="text-xs text-muted-foreground">{t("You can't change it later. The average is shown to others, your words only to the other side and InRaf.")}</p>
        </div>
      )}
    </Card>
  );
}
