import { useState } from "react";
import { localApprox } from "@/lib/data";
import { Link, useParams } from "wouter";
import { Shell, PrimaryButton } from "@/components/shell";
import { Card, ErrorNote, Field, Notice, Pill, inputCls, toneFor } from "@/components/kit";
import { IsoFloor } from "@/components/iso-floor";
import { PhotoGallery, PhotoUploader } from "@/components/photos";
import { LIVE, isMine, useSession, useStore } from "@/lib/store";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import type { RentalTerms, Shop, ShelfSpec } from "@/lib/types";
import { useFeature } from "@/hooks/use-feature";
import { StreetMap } from "@/components/street-map";
import { geoOf } from "@/components/listing-bits";
import { CloseShop, ClosedNotice, OwnerSpaces } from "@/components/owner-spaces";
import { WALKIN } from "@/lib/walkin-on";
import { ShopTrustForm } from "@/components/trust-bits";
import { msg, t, tj, tm } from "@/i18n";

const TERM_LABEL: Record<"maintenance" | "display" | "liability" | "dispute", string> = { maintenance: msg("Maintenance"), display: msg("Display"), liability: msg("Liability"), dispute: msg("Dispute") };

export default function ShopSettings() {
  const { id } = useParams<{ id: string }>();
  const st = useStore();
  const shop = st.shops.find((s) => s.id === id);
  if (!shop) return <Shell title={t("Store not found")} back="/owner-dashboard"><p className="mt-20 text-center text-muted-foreground">{t("No store here.")}</p></Shell>;
  return <Form key={shop.id} shop={shop} />;
}

/** Map discovery: the owner clicks the map where the shop's door is. Saved straight away, separately from the form. */
function PinCard({ shop }: { shop: Shop }) {
  const map = useFeature("map");
  const { act, error, pending } = useAct();
  const geo = shop.listing.geo;
  const [pick, setPick] = useState<{ lat: number; lng: number } | null>(null);
  if (!map.on) return null;
  const at = pick ?? (geo ? { lat: geo[0], lng: geo[1] } : null);
  const [lat, lng] = geoOf(shop);
  return (
    <Card className="space-y-3" testId="card-pin">
      <div>
        <p className="font-display text-lg font-bold">{t("Your shop on the map")}</p>
        <p className="text-sm text-muted-foreground">{shop.city ? t("Click the map where your shop's door is, then save. Makers see this pin on the map of {city}.", { city: shop.city }) : t("Click the map where your shop's door is, then save. Makers see this pin on the map of your city.")} {map.preview && <b>{t("Preview: the map is switched off for everyone else.")}</b>}</p>
      </div>
      <StreetMap points={at ? [{ id: "pin", lat: at.lat, lng: at.lng, label: shop.name }] : []} center={{ lat, lng }} onPlace={(la, ln) => setPick({ lat: la, lng: ln })} height={320} testId="map-pin-picker" />
      <ErrorNote error={error && tm(error)} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="min-w-0 flex-1 text-muted-foreground" data-testid="text-pin">{at ? `${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}${pick ? ` ${t("(not saved yet)")}` : ""}` : t("No pin yet: makers see an approximate location.")}</span>
        {pick && <PrimaryButton disabled={pending} onClick={() => void act(() => actions.setShopPin(shop.id, pick.lat, pick.lng), t("Pin saved")).then((r) => { if (r.ok) setPick(null); })} data-testid="button-save-pin">{t("Save pin")}</PrimaryButton>}
        {geo && !pick && <button type="button" className="text-sm underline" disabled={pending} onClick={() => act(() => actions.setShopPin(shop.id, null, null), t("Pin removed"))} data-testid="button-remove-pin">{t("Remove pin")}</button>}
      </div>
    </Card>
  );
}

function Form({ shop }: { shop: Shop }) {
  const session = useSession();
  const { act, error, pending } = useAct();
  const [info, setInfo] = useState({ name: shop.name, address: shop.address, registration: shop.registration, ownerName: shop.ownerName, price: shop.price, floorNote: shop.floorNote, city: shop.city, hours: shop.hours ?? "" });
  const [shelf, setShelf] = useState<ShelfSpec>(shop.shelf);
  const [terms, setTerms] = useState<RentalTerms>(shop.terms);
  const [photos, setPhotos] = useState(shop.photos);
  const isNew = typeof window !== "undefined" && window.location.search.includes("new=1");

  const save = () => act(() => actions.updateShop(shop.id, { ...info, photos, price: Number(info.price), shelf: { widthCm: Number(shelf.widthCm), heightCm: Number(shelf.heightCm), depthCm: Number(shelf.depthCm), capacity: Math.floor(Number(shelf.capacity)) }, terms: { ...terms, months: Math.floor(Number(terms.months)), deposit: Number(terms.deposit), taxRate: Number(terms.taxRate), lateFeePct: Number(terms.lateFeePct), graceDays: Math.floor(Number(terms.graceDays)) } }), t("Store details saved"));
  const n = (v: string) => (v === "" ? 0 : Number(v));
  const ro = !isMine(shop, session) && !session.me?.isAdmin;

  return (
    <Shell title={t("{shop} settings", { shop: shop.name })} back="/owner-dashboard?tab=stores">
      <div className="text-center">
        <h1 className="font-display text-4xl font-bold md:text-5xl">{shop.name}</h1>
        <div className="mt-2 flex justify-center gap-2"><Pill testId="status-store" tone={toneFor(shop.status)}>{t(shop.status)}</Pill></div>
      </div>
      <div className="mx-auto mt-5 max-w-3xl space-y-3">
        {isNew && <Notice tone="good">{t("Submitted. Add the details below — they go into every new contract snapshot.")}</Notice>}
        {shop.status === "pending" && <Notice tone="warn">{session.live ? <>{t("Waiting for approval. The InRaf team reviews every new store, and you'll see the decision in your notifications.")}{session.me?.isAdmin && <> {tj("Approve it in the {console}.", { console: <Link href="/admin?tab=stores" className="underline" data-testid="link-admin-stores">{t("Admin console")}</Link> })}</>}</> : <>{tj("Waiting for platform approval. In this demo, switch to the admin view and approve it in the {console}.", { console: <Link href="/admin?tab=stores" className="underline" data-testid="link-admin-stores">{t("Admin console")}</Link> })}</>}</Notice>}
        {WALKIN && isMine(shop, session) && <ClosedNotice shop={shop} />}
        {ro && <Notice tone="mute">{t("Sample store — read-only.")}</Notice>}
      </div>
      {WALKIN && isMine(shop, session) && !shop.closedAt && <div className="mx-auto mt-8 max-w-6xl border-b border-border pb-12"><OwnerSpaces shop={shop} name={info.name} onName={(name) => setInfo((x) => ({ ...x, name }))} /></div>}
      <div className="mx-auto mt-6 grid max-w-3xl gap-5">
        <Card className="space-y-4">
          <p className="font-display text-lg font-bold">{t("Store & registration")}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Store name")}><input disabled={ro} value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} className={inputCls} data-testid="input-name" /></Field>
            <Field label={t("Owner name")}><input disabled={ro} value={info.ownerName} onChange={(e) => setInfo({ ...info, ownerName: e.target.value })} className={inputCls} data-testid="input-owner" /></Field>
            <Field label={t("Address")}><input disabled={ro} value={info.address} onChange={(e) => setInfo({ ...info, address: e.target.value })} className={inputCls} data-testid="input-address" /></Field>
            <Field label={t("Opening hours")} hint={t("Shown to makers, e.g. Sat–Thu 9:00–22:00, Fri 14:00–22:00")}><input disabled={ro} maxLength={120} value={info.hours} onChange={(e) => setInfo({ ...info, hours: e.target.value })} className={inputCls} data-testid="input-hours" /></Field>
            <Field label={t("Registration no.")} hint={LIVE ? t("Your commercial registration number. You, the InRaf team and makers who ask for a shelf see it.") : t("Demo value only — don't enter real registration data.")}><input disabled={ro} value={info.registration} onChange={(e) => setInfo({ ...info, registration: e.target.value })} className={inputCls} data-testid="input-registration" /></Field>
          </div>
        </Card>
        {WALKIN && isMine(shop, session) && <ShopTrustForm shop={shop} />}
        {!ro && <PinCard shop={shop} />}
        <Card className="space-y-4" testId="card-photos">
          <div>
            <p className="font-display text-lg font-bold">{t("Photos")}</p>
            <p className="text-sm text-muted-foreground">{t("Makers see these first. Retake them when the shelf or the shop changes.")}</p>
          </div>
          {ro ? <PhotoGallery shop={shop} /> : <PhotoUploader photos={photos} onChange={setPhotos} />}
        </Card>
        <Card className="space-y-4">
          <p className="font-display text-lg font-bold">{t("Each shelf")}</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Field label={t("Width cm")}><input disabled={ro || !!shop.spaces} type="number" value={shelf.widthCm} onChange={(e) => setShelf({ ...shelf, widthCm: n(e.target.value) })} className={inputCls} data-testid="input-width" /></Field>
            <Field label={t("Height cm")}><input disabled={ro || !!shop.spaces} type="number" value={shelf.heightCm} onChange={(e) => setShelf({ ...shelf, heightCm: n(e.target.value) })} className={inputCls} data-testid="input-height" /></Field>
            <Field label={t("Depth cm")}><input disabled={ro || !!shop.spaces} type="number" value={shelf.depthCm} onChange={(e) => setShelf({ ...shelf, depthCm: n(e.target.value) })} className={inputCls} data-testid="input-depth" /></Field>
            <Field label={t("Capacity units")}><input disabled={ro} type="number" value={shelf.capacity} onChange={(e) => setShelf({ ...shelf, capacity: n(e.target.value) })} className={inputCls} data-testid="input-capacity" /></Field>
          </div>
          {shop.spaces && <p className="text-sm text-muted-foreground">{t("Each space has its own size and rent. Change them in the list of spaces above.")}</p>}
          <Field label={t("Location in store")}><input disabled={ro} value={info.floorNote} onChange={(e) => setInfo({ ...info, floorNote: e.target.value })} className={inputCls} data-testid="input-floor" /></Field>
          <div className="mx-auto w-full max-w-xs"><IsoFloor width={shop.width} depth={shop.depth} bricks={shop.bricks} hue={shop.hue} /></div>
          <p className="text-center text-xs text-muted-foreground">{t("Floor plan: raised spots hold {count} shelf tier each.", { count: shop.tiers }, "Floor plan: raised spots hold {count} shelf tiers each.")}</p>
        </Card>
        <Card className="space-y-4">
          <p className="font-display text-lg font-bold">{t("Rental terms")}</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Field label={t("Rent EUR / month")} hint={shop.spaces ? t("Your lowest rent. Change rents in the list of spaces above.") : localApprox(info.price, shop.country) || undefined}><input disabled={ro || !!shop.spaces} type="number" value={shop.spaces ? shop.price : info.price} onChange={(e) => setInfo({ ...info, price: n(e.target.value) })} className={inputCls} data-testid="input-price" /></Field>
            <Field label={t("Duration (months)")}><input disabled={ro} type="number" value={terms.months} onChange={(e) => setTerms({ ...terms, months: n(e.target.value) })} className={inputCls} data-testid="input-months" /></Field>
            <Field label={t("Deposit EUR")}><input disabled={ro} type="number" value={terms.deposit} onChange={(e) => setTerms({ ...terms, deposit: n(e.target.value) })} className={inputCls} data-testid="input-deposit" /></Field>
            <Field label={t("Tax % (illustrative)")}><input disabled={ro} type="number" value={terms.taxRate} onChange={(e) => setTerms({ ...terms, taxRate: n(e.target.value) })} className={inputCls} data-testid="input-tax" /></Field>
            <Field label={t("Late fee %")}><input disabled={ro} type="number" value={terms.lateFeePct} onChange={(e) => setTerms({ ...terms, lateFeePct: n(e.target.value) })} className={inputCls} data-testid="input-late" /></Field>
            <Field label={t("Grace days")}><input disabled={ro} type="number" value={terms.graceDays} onChange={(e) => setTerms({ ...terms, graceDays: n(e.target.value) })} className={inputCls} data-testid="input-grace" /></Field>
            <Field label={t("Notice to end early (days)")} hint={t("A maker who leaves before the end pays rent for these days.")}><input disabled={ro} type="number" min={0} max={90} value={terms.noticeDays ?? 30} onChange={(e) => setTerms({ ...terms, noticeDays: Math.min(90, Math.max(0, n(e.target.value))) })} className={inputCls} data-testid="input-notice" /></Field>
          </div>
          <Field label={t("Renewal")}><select disabled={ro} value={terms.renewal} onChange={(e) => setTerms({ ...terms, renewal: e.target.value as RentalTerms["renewal"] })} className={inputCls} data-testid="select-renewal"><option value="manual">{t("Manual renewal (new signed version)")}</option><option value="auto-offer">{t("Offer renewal before expiry")}</option><option value="none">{t("No renewal")}</option></select></Field>
          {(["maintenance", "display", "liability", "dispute"] as const).map((k) => (
            <Field key={k} label={t(TERM_LABEL[k])}><textarea disabled={ro} rows={2} value={terms[k]} onChange={(e) => setTerms({ ...terms, [k]: e.target.value })} className={inputCls} data-testid={`input-${k}`} /></Field>
          ))}
          <p className="text-xs text-muted-foreground">{LIVE ? t("Template wording. Not legal advice; have your terms reviewed for your country.") : t("Template wording for the demo. Not legal advice; have real terms reviewed for your jurisdiction.")}</p>
        </Card>
        <ErrorNote error={error && tm(error)} />
        {!ro && <PrimaryButton disabled={pending} onClick={save} data-testid="button-save-store">{t("Save details")}</PrimaryButton>}
        {WALKIN && isMine(shop, session) && <CloseShop shop={shop} />}
      </div>
    </Shell>
  );
}
