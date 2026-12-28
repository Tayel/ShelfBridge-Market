/** The optional part of a shelf request: brand, products and pictures. The same fields show on the contract page afterwards. */
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Plus, X } from "lucide-react";
import { Card, Field, inputCls } from "@/components/kit";
import { LIVE, apiRequest } from "@/lib/store";
import type { ProductLine } from "@/lib/chosen";
import type { Contract } from "@/lib/types";
import { eur, fmtDate } from "@/lib/util";
import { CATEGORIES, categoryLabel } from "@/lib/data";
import { CERT_HINT, CERT_KINDS } from "@/lib/trust";
import { t, tm } from "@/i18n";

export const MAX_LINES = 6;
const LIMIT = 580_000;

/** Make a picture small enough to send. Cut-outs from the walk-in have clear backgrounds, so they get a white one. */
export function shrinkPicture(src: string, limit = LIMIT): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      for (const [edge, q] of [[1000, 0.8], [800, 0.7], [600, 0.6]] as const) {
        const k = Math.min(1, edge / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        const g = c.getContext("2d")!;
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        const out = c.toDataURL("image/jpeg", q);
        if (out.length <= limit) return resolve(out);
      }
      reject(new Error("That picture is too large."));
    };
    img.onerror = () => reject(new Error("Couldn't read that photo. Try a JPEG or PNG."));
    img.src = src;
  });
}

export function ApplicationFields({ brand, registration = "", restock = "", products, onChange }: { brand: string; registration?: string; restock?: string; products: ProductLine[]; onChange: (p: { brand?: string; registration?: string; restock?: string; products?: ProductLine[] }) => void }) {
  const file = useRef<HTMLInputElement>(null), row = useRef(0), forCert = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const lines = products.length ? products : [{ name: "", price: "" }];
  const set = (i: number, p: Partial<ProductLine>) => onChange({ products: lines.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const add = async (f?: File) => {
    if (file.current) file.current.value = "";
    if (!f) return;
    const url = URL.createObjectURL(f);
    try { const image = await shrinkPicture(url), i = row.current; if (forCert.current) set(i, { certificate: { kind: "other", number: "", ...lines[i]?.certificate, image } }); else set(i, { image }); setError(null); }
    catch (e) { setError(tm((e as Error).message)); }
    finally { URL.revokeObjectURL(url); }
  };
  return (
    <div className="space-y-3" data-testid="application-fields">
      <Field label={t("Your brand (optional)")}><input value={brand} maxLength={60} onChange={(e) => onChange({ brand: e.target.value })} className={inputCls} data-testid="input-brand" /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Your business number (optional)")}><input value={registration} maxLength={60} onChange={(e) => onChange({ registration: e.target.value })} className={inputCls} data-testid="input-maker-registration" /></Field>
        <Field label={t("How often will you bring stock? (optional)")}><input value={restock} maxLength={160} placeholder={t("For example: every Monday")} onChange={(e) => onChange({ restock: e.target.value })} className={inputCls} data-testid="input-maker-restock" /></Field>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">{t("Your products (optional)")}</legend>
        <ul className="mt-1.5 space-y-2">
          {lines.map((p, i) => (
            <li key={i} className="space-y-2"><div className="flex items-center gap-2">
              {LIVE && (p.image
                ? <button type="button" onClick={() => set(i, { image: undefined })} aria-label={t("Remove the picture")} className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-border bg-white" data-testid={`product-picture-${i}`}><img src={p.image} alt="" className="h-full w-full object-contain" /><X className="absolute end-0 top-0 h-4 w-4 rounded-full bg-background" /></button>
                : <button type="button" onClick={() => { row.current = i; forCert.current = false; file.current?.click(); }} aria-label={t("Add a picture")} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-dashed border-border hover:border-primary/40" data-testid={`add-picture-${i}`}><ImagePlus className="h-4 w-4" /></button>)}
              <input value={p.name} maxLength={80} onChange={(e) => set(i, { name: e.target.value })} placeholder={t("Product name")} aria-label={t("Product name")} className={`${inputCls} min-w-0 flex-1`} data-testid={`input-product-${i}`} />
              <input type="number" min={0} step="0.01" value={p.price} onChange={(e) => set(i, { price: e.target.value })} placeholder="€" aria-label={t("Price in euros")} className={`${inputCls} !w-24 shrink-0`} data-testid={`input-product-price-${i}`} />
              {lines.length > 1 && <button type="button" onClick={() => onChange({ products: lines.filter((_, j) => j !== i) })} aria-label={t("Remove")} className="grid h-11 w-8 shrink-0 place-items-center"><X className="h-4 w-4" /></button>}</div>
              {p.name.trim() && <CertificateFields i={i} p={p} set={(x) => set(i, x)} onPicture={() => { row.current = i; forCert.current = true; file.current?.click(); }} />}
            </li>
          ))}
        </ul>
      </fieldset>
      {lines.length < MAX_LINES && <button type="button" onClick={() => onChange({ products: [...lines, { name: "", price: "" }] })} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary" data-testid="button-add-product"><Plus className="h-4 w-4" />{t("Add another product")}</button>}
      {LIVE && <p className="text-xs text-muted-foreground">{t("Only the shop, the InRaf team and you can see these details and pictures.")}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => void add(e.target.files?.[0])} data-testid="input-picture-file" />
    </div>
  );
}

/** What kind of product it is, and the certificate that proves it may be sold. */
function CertificateFields({ i, p, set, onPicture }: { i: number; p: ProductLine; set: (x: Partial<ProductLine>) => void; onPicture: () => void }) {
  const c = p.certificate, hint = p.category ? CERT_HINT[p.category] : undefined;
  const edit = (x: Partial<NonNullable<ProductLine["certificate"]>>) => set({ certificate: { kind: "other", number: "", ...c, ...x } });
  return (
    <div className="space-y-2 rounded-2xl bg-muted/50 p-3">
      <select value={p.category ?? ""} onChange={(e) => set({ category: e.target.value || undefined })} aria-label={t("Kind of product")} className={inputCls} data-testid={`select-category-${i}`}><option value="">{t("Kind of product")}</option>{CATEGORIES.map((x) => <option key={x.id} value={x.id}>{t(x.label)}</option>)}</select>
      {hint && <p className="text-xs text-muted-foreground">{t(hint)} {t("Rules differ by country, so check yours.")}</p>}
      {!c ? <button type="button" onClick={() => edit({ kind: p.category === "food" || p.category === "drinks" ? "food" : p.category === "beauty" ? "beauty" : "other" })} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary" data-testid={`button-add-certificate-${i}`}><Plus className="h-4 w-4" />{t("Add a certificate")}</button> : (
        <div className="grid gap-2 sm:grid-cols-2" data-testid={`certificate-${i}`}>
          <select value={c.kind} onChange={(e) => edit({ kind: e.target.value })} aria-label={t("Certificate")} className={inputCls} data-testid={`select-certificate-${i}`}>{CERT_KINDS.map((k) => <option key={k.id} value={k.id}>{t(k.label)}</option>)}</select>
          <input value={c.number} maxLength={60} onChange={(e) => edit({ number: e.target.value })} placeholder={t("Certificate number")} aria-label={t("Certificate number")} className={inputCls} data-testid={`input-certificate-${i}`} />
          <input value={c.issuer ?? ""} maxLength={80} onChange={(e) => edit({ issuer: e.target.value })} placeholder={t("Issued by")} aria-label={t("Issued by")} className={inputCls} data-testid={`input-issuer-${i}`} />
          <label className="text-xs text-muted-foreground">{t("Valid until")}<input type="date" value={c.until ?? ""} onChange={(e) => edit({ until: e.target.value })} className={inputCls} data-testid={`input-until-${i}`} /></label>
          {LIVE && <button type="button" onClick={onPicture} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary" data-testid={`button-certificate-picture-${i}`}>{c.image ? <img src={c.image} alt="" className="h-11 w-11 rounded-xl border border-border object-cover" /> : <ImagePlus className="h-4 w-4" />}{c.image ? t("Change the photo") : t("Add a photo of it")}</button>}
          <button type="button" onClick={() => set({ certificate: undefined })} className="min-h-11 text-start text-sm underline">{t("Remove the certificate")}</button>
        </div>
      )}
    </div>
  );
}

export const certificatePicturesOf = (products: ProductLine[]) => products.filter((p) => p.certificate?.image && p.certificate.number.trim()).map((p) => ({ product: p.name.trim(), url: p.certificate!.image! }));
export const picturesOf = (products: ProductLine[]) => products.filter((p) => p.image).map((p) => ({ product: p.name.trim(), url: p.image! }));

/** What the maker wrote about their products, for both sides of the contract. */
export function ApplicationCard({ c }: { c: Contract }) {
  const [pics, setPics] = useState<{ product: string; url: string; kind?: string }[]>([]);
  useEffect(() => {
    if (!LIVE) return;
    let on = true;
    void apiRequest<{ pictures?: { product: string; url: string; kind?: string }[] }>(`/requests/${c.id}/pictures`).then((r) => { if (on && r.pictures) setPics(r.pictures.filter((p) => p.kind === "product" || p.kind === "certificate")); }).catch(() => undefined);
    return () => { on = false; };
  }, [c.id]);
  const a = c.application;
  if (!a && !pics.length) return null;
  return (
    <Card testId="card-application">
      <p className="font-display text-lg font-bold">{t("What the maker wants to sell")}</p>
      {a?.brand && <p className="mt-1 font-semibold">{a.brand}</p>}
      {!!a?.products?.length && <ul className="mt-2 divide-y divide-border text-sm">{a.products.map((p, i) => <li key={i} className="flex justify-between gap-3 py-2"><span>{p.name}{p.category && <span className="text-muted-foreground"> · {categoryLabel(p.category)}</span>}{p.certificate && <span className="block text-xs text-muted-foreground">{t(CERT_KINDS.find((k) => k.id === p.certificate!.kind)!.label)}: {[p.certificate.number, p.certificate.issuer, p.certificate.until && fmtDate(p.certificate.until)].filter(Boolean).join(" · ")}</span>}</span>{p.price ? <span className="tabular-nums">{eur(p.price)}</span> : null}</li>)}</ul>}
      {pics.length > 0 && <div className="mt-3 grid grid-cols-3 gap-2">{pics.map((p, i) => <img key={i} src={p.url} alt={p.kind === "certificate" ? `${t("Certificate")}: ${p.product}` : p.product || t("Product picture")} className="aspect-square w-full rounded-2xl border border-border bg-white object-contain" />)}</div>}
    </Card>
  );
}
