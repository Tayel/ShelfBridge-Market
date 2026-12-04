import { useMemo, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { Check, X } from "lucide-react";
import { Shell, PrimaryButton } from "@/components/shell";
import { Card, ErrorNote, Field, ProductImage, inputCls } from "@/components/kit";
import { LIVE, useStore } from "@/lib/store";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import { CATEGORIES, COUNTRIES, EXPIRING_WINDOW_DAYS, OFFERS, SWATCHES, categoryLabel, countryName, offerTitle } from "@/lib/data";
import { shelfLabel, shelfUnits } from "@/lib/selectors";
import { addDays, today, usd } from "@/lib/util";
import type { ListingInput } from "@/lib/ops";
import { t, tj, tm } from "@/i18n";

export default function ProductForm() {
  const params = useParams<{ tokenId?: string; id?: string }>();
  const st = useStore();
  const [, go] = useLocation();
  const { act, error, pending } = useAct();
  const existing = params.id ? st.listings.find((l) => l.id === params.id) : undefined;
  const tokenId = existing?.tokenId ?? params.tokenId ?? "";
  const token = st.tokens.find((x) => x.id === tokenId);
  const shop = st.shops.find((s) => s.id === token?.shopId);

  const [f, setF] = useState<ListingInput>(() => existing
    ? { name: existing.name, sku: existing.sku, category: existing.category, description: existing.description, color: existing.color, imageUrl: existing.imageUrl, origin: existing.origin, retail: existing.retail, cost: existing.cost, taxRate: existing.taxRate, batch: existing.batch, expiry: existing.expiry, initialQty: existing.initialQty, offer: existing.offer, wasPrice: existing.wasPrice, story: existing.story }
    : { name: "", sku: "", category: shop?.categories[0] ?? "food", description: "", color: SWATCHES[0], imageUrl: "", origin: shop?.country ?? "EG", retail: 9.5, cost: 4, taxRate: shop?.terms.taxRate ?? 10, batch: "", expiry: "", initialQty: 6 });
  const set = <K extends keyof ListingInput>(k: K, v: ListingInput[K]) => setF((x) => ({ ...x, [k]: v }));

  const checks = useMemo(() => {
    if (!shop) return [];
    const minExp = addDays(today(), 60);
    return [
      { id: "cat", ok: shop.categories.includes(f.category), text: shop.categories.includes(f.category) ? t("{category} allowed here", { category: t(categoryLabel(f.category)) }) : t("{shop} doesn't take {category}", { shop: shop.name, category: t(categoryLabel(f.category)).toLowerCase() }) },
      f.offer === "expiring"
        ? { id: "exp", ok: !!f.expiry && f.expiry <= addDays(today(), EXPIRING_WINDOW_DAYS) && Number(f.wasPrice) > Number(f.retail), text: !f.expiry ? t("About to Expire: set the expiry date") : f.expiry > addDays(today(), EXPIRING_WINDOW_DAYS) ? t("About to Expire: must expire within {count} days", { count: EXPIRING_WINDOW_DAYS }) : Number(f.wasPrice) > Number(f.retail) ? t("Near-date offer, {pct}% below usual price", { pct: Math.round((1 - Number(f.retail) / Number(f.wasPrice)) * 100) }) : t("About to Expire: usual price must be above the offer price") }
        : { id: "exp", ok: !f.expiry || f.expiry >= minExp, text: !f.expiry ? t("Not perishable") : f.expiry >= minExp ? t("Expiry is 60+ days away") : t("Expires within 60 days (sample rule)") },
      ...(f.offer === "flying" ? [{ id: "fly", ok: shop.venue === "airport" && f.origin === shop.country && !!f.story?.trim(), text: shop.venue !== "airport" ? t("About to Fly Inside: airport shops only") : f.origin !== shop.country ? t("About to Fly Inside: must be made in {country}", { country: t(countryName(shop.country)) }) : !f.story?.trim() ? t("About to Fly Inside: add the product's story") : t("Made in {country}, sold at the airport", { country: t(countryName(shop.country)) }) }] : []),
      { id: "alc", ok: !(f.category === "alcohol" && shop.country === "AE"), text: f.category === "alcohol" && shop.country === "AE" ? t("Alcohol restricted at this store (sample rule)") : t("No sample destination rule hit") },
      { id: "cap", ok: shelfUnits(st, tokenId, existing?.id) + (existing && existing.status !== "pending" && existing.status !== "rejected" ? existing.available : f.initialQty) <= shop.shelf.capacity, text: t("Shelf capacity {count} units", { count: shop.shelf.capacity }) },
    ];
  }, [f, shop, st, tokenId, existing]);

  if (!token || !shop) return <Shell title={t("Not found")} back="/dashboard"><p className="mt-20 text-center text-muted-foreground">{tj("Shelf not found. {link}", { link: <Link href="/dashboard" className="text-primary underline">{t("Holder portal")}</Link> })}</p></Shell>;

  const lockedQty = !!existing && existing.status !== "pending" && existing.status !== "rejected" && existing.status !== "draft";
  const submit = async () => {
    const payload: ListingInput = { ...f, imageUrl: f.imageUrl?.trim() || undefined, expiry: f.expiry || undefined, offer: f.offer || undefined, wasPrice: f.offer === "expiring" && f.wasPrice ? Number(f.wasPrice) : undefined, story: f.offer === "flying" ? f.story?.trim() || undefined : undefined, retail: Number(f.retail), cost: Number(f.cost), taxRate: Number(f.taxRate), initialQty: Math.floor(Number(f.initialQty)) };
    const r = await (existing ? act(() => actions.updateListing(existing.id, payload), t("Product saved")) : act(() => actions.createListing(token.id, payload), t("Sent to store owner for approval")));
    if (r.ok) go(`/shelf/${token.id}`);
  };
  const num = (k: "retail" | "cost" | "taxRate" | "initialQty") => (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value === "" ? 0 : Number(e.target.value));

  return (
    <Shell title={existing ? t("Edit {name}", { name: existing.name }) : t("Add a product")} back={`/shelf/${token.id}`}>
      <div className="text-center">
        <p className="text-sm text-muted-foreground">{shop.name} · {shelfLabel(shop, token.slot)}</p>
        <h1 className="font-display text-4xl font-bold md:text-5xl">{existing ? t("Edit product") : t("Add a product")}</h1>
      </div>
      <div className="mx-auto mt-8 grid max-w-5xl gap-6 lg:grid-cols-[1fr_300px]">
        <Card className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Product name")}><input value={f.name} onChange={(e) => set("name", e.target.value)} className={inputCls} data-testid="input-product-name" /></Field>
            <Field label={t("SKU")}><input value={f.sku} onChange={(e) => set("sku", e.target.value)} className={inputCls} placeholder={t("e.g. {example}", { example: "DUKK-EG-02" })} data-testid="input-sku" /></Field>
            <Field label={t("Category")}><select value={f.category} onChange={(e) => set("category", e.target.value)} className={inputCls} data-testid="select-category">{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{t(c.label)}</option>)}</select></Field>
            <Field label={t("Made in")}><select value={f.origin} onChange={(e) => set("origin", e.target.value)} className={inputCls} data-testid="select-origin">{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{t(c.name)}</option>)}</select></Field>
          </div>
          <Field label={t("Shelf offer")} hint={f.offer ? t(OFFERS.find((o) => o.id === f.offer)?.tagline ?? "") : t("Optional: list it under one of the two special offers")}>
            <select value={f.offer ?? ""} onChange={(e) => { const v = (e.target.value || undefined) as ListingInput["offer"]; set("offer", v); if (v === "flying") set("origin", shop.country); }} className={inputCls} data-testid="select-offer">
              <option value="">{t("Regular product")}</option>
              {OFFERS.map((o) => <option key={o.id} value={o.id}>{t(o.title)}</option>)}
            </select>
          </Field>
          {f.offer === "expiring" && (
            <Field label={t("Usual price (USD)")} hint={t("Shown crossed out next to the offer price. The batch must expire within {count} days.", { count: EXPIRING_WINDOW_DAYS })}>
              <input type="number" step="0.1" min={0} value={f.wasPrice ?? ""} onChange={(e) => set("wasPrice", e.target.value === "" ? undefined : Number(e.target.value))} className={inputCls} data-testid="input-was-price" />
            </Field>
          )}
          {f.offer === "flying" && (
            <Field label={t("Product story")} hint={t("Who makes it and where it comes from. Must be made in {country}.", { country: t(countryName(shop.country)) })}>
              <textarea rows={2} maxLength={400} value={f.story ?? ""} onChange={(e) => set("story", e.target.value)} className={inputCls} data-testid="input-story" />
            </Field>
          )}
          <Field label={t("Description")}><textarea rows={2} value={f.description} onChange={(e) => set("description", e.target.value)} className={inputCls} data-testid="input-description" /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t("Retail (USD)")}><input type="number" step="0.1" min={0} value={f.retail} onChange={num("retail")} className={inputCls} data-testid="input-retail" /></Field>
            <Field label={t("Unit cost (USD)")}><input type="number" step="0.1" min={0} value={f.cost} onChange={num("cost")} className={inputCls} data-testid="input-cost" /></Field>
            <Field label={t("Tax % (illustrative)")}><input type="number" step="0.5" min={0} max={40} value={f.taxRate} onChange={num("taxRate")} className={inputCls} data-testid="input-tax" /></Field>
            <Field label={t("Batch")}><input value={f.batch} onChange={(e) => set("batch", e.target.value)} className={inputCls} data-testid="input-batch" /></Field>
            <Field label={f.offer === "expiring" ? t("Expiry") : t("Expiry (optional)")}><input type="date" min={today()} value={f.expiry ?? ""} onChange={(e) => set("expiry", e.target.value)} className={inputCls} data-testid="input-expiry" /></Field>
            <Field label={t("Initial quantity")} hint={lockedQty ? t("Use Restock on the shelf page") : undefined}><input type="number" min={1} step={1} disabled={lockedQty} value={f.initialQty} onChange={num("initialQty")} className={inputCls} data-testid="input-qty" /></Field>
          </div>
          <div>
            <p className="mb-1.5 text-sm font-medium">{t("Image")}</p>
            <div className="flex flex-wrap gap-2">
              {SWATCHES.map((c) => <button key={c} type="button" aria-label={t("Colour {color}", { color: c })} aria-pressed={f.color === c && !f.imageUrl} onClick={() => { set("color", c); set("imageUrl", ""); }} className={`h-8 w-8 rounded-full ring-offset-2 transition ${f.color === c && !f.imageUrl ? "ring-2 ring-primary" : ""}`} style={{ background: c }} data-testid={`swatch-${c.slice(1)}`} />)}
            </div>
            <input value={f.imageUrl ?? ""} onChange={(e) => set("imageUrl", e.target.value)} className={`${inputCls} mt-2`} placeholder={LIVE ? t("…or a short https:// image URL") : t("…or a short https:// image URL (no uploads in this demo)")} data-testid="input-image-url" />
          </div>
          <ErrorNote error={error && tm(error)} />
          <PrimaryButton disabled={pending} onClick={submit} data-testid="button-save-product">{existing ? t("Save changes") : t("Submit for owner approval")}</PrimaryButton>
          {existing && <p className="text-xs text-muted-foreground">{t("Changing name, price, category, tax, batch or expiry sends it back for owner approval.")}</p>}
        </Card>
        <div className="space-y-4">
          <Card className="flex flex-col items-center text-center">
            <ProductImage color={f.color} url={f.imageUrl || undefined} name={f.name || t("Preview")} className="h-28 w-28" />
            <p className="font-display mt-3 text-lg font-bold">{f.name || t("Your product")}</p>
            <p className="text-sm text-muted-foreground">{t(countryName(f.origin))} · {t(categoryLabel(f.category))}</p>
            {f.offer && <p className="mt-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{t(offerTitle(f.offer))}{f.offer === "expiring" && f.wasPrice ? ` · ${t("{price} instead of {was}", { price: usd(Number(f.retail)), was: usd(Number(f.wasPrice)) })}` : ""}</p>}
          </Card>
          <Card>
            <p className="font-display font-bold">{t("Sample compatibility checks")}</p>
            <ul className="mt-2 space-y-1.5 text-sm" data-testid="list-checks">
              {checks.map((c) => <li key={c.id} className="flex items-start gap-2"><span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${c.ok ? "bg-secondary text-secondary-foreground" : "bg-destructive/10 text-destructive"}`}>{c.ok ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}</span>{c.text}</li>)}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">{LIVE ? t("For the store owner's review only.") : t("Demonstrative only.")} {t("Not legal, customs or regulatory clearance. Capacity is enforced; the others inform the owner's decision.")}</p>
          </Card>
        </div>
      </div>
    </Shell>
  );
}
