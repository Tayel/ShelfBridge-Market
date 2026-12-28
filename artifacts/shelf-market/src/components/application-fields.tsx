/** The optional part of a shelf request: brand, products and pictures. The same fields show on the contract page afterwards. */
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Plus, X } from "lucide-react";
import { Card, Field, inputCls } from "@/components/kit";
import { LIVE, apiRequest } from "@/lib/store";
import type { ProductLine } from "@/lib/chosen";
import type { Contract } from "@/lib/types";
import { eur } from "@/lib/util";
import { t, tm } from "@/i18n";

export const MAX_LINES = 6;
const LIMIT = 580_000;

/** Make a picture small enough to send. Cut-outs from the walk-in have clear backgrounds, so they get a white one. */
export function shrinkPicture(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      for (const [edge, q] of [[1000, 0.8], [800, 0.7], [600, 0.6]] as const) {
        const k = Math.min(1, edge / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        const g = c.getContext("2d")!;
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        const out = c.toDataURL("image/jpeg", q);
        if (out.length <= LIMIT) return resolve(out);
      }
      reject(new Error("That picture is too large."));
    };
    img.onerror = () => reject(new Error("Couldn't read that photo. Try a JPEG or PNG."));
    img.src = src;
  });
}

export function ApplicationFields({ brand, products, onChange }: { brand: string; products: ProductLine[]; onChange: (p: { brand?: string; products?: ProductLine[] }) => void }) {
  const file = useRef<HTMLInputElement>(null), row = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const lines = products.length ? products : [{ name: "", price: "" }];
  const set = (i: number, p: Partial<ProductLine>) => onChange({ products: lines.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const add = async (f?: File) => {
    if (file.current) file.current.value = "";
    if (!f) return;
    const url = URL.createObjectURL(f);
    try { set(row.current, { image: await shrinkPicture(url) }); setError(null); }
    catch (e) { setError(tm((e as Error).message)); }
    finally { URL.revokeObjectURL(url); }
  };
  return (
    <div className="space-y-3" data-testid="application-fields">
      <Field label={t("Your brand (optional)")}><input value={brand} maxLength={60} onChange={(e) => onChange({ brand: e.target.value })} className={inputCls} data-testid="input-brand" /></Field>
      <fieldset>
        <legend className="text-sm font-medium">{t("Your products (optional)")}</legend>
        <ul className="mt-1.5 space-y-2">
          {lines.map((p, i) => (
            <li key={i} className="flex items-center gap-2">
              {LIVE && (p.image
                ? <button type="button" onClick={() => set(i, { image: undefined })} aria-label={t("Remove the picture")} className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-border bg-white" data-testid={`product-picture-${i}`}><img src={p.image} alt="" className="h-full w-full object-contain" /><X className="absolute end-0 top-0 h-4 w-4 rounded-full bg-background" /></button>
                : <button type="button" onClick={() => { row.current = i; file.current?.click(); }} aria-label={t("Add a picture")} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-dashed border-border hover:border-primary/40" data-testid={`add-picture-${i}`}><ImagePlus className="h-4 w-4" /></button>)}
              <input value={p.name} maxLength={80} onChange={(e) => set(i, { name: e.target.value })} placeholder={t("Product name")} aria-label={t("Product name")} className={`${inputCls} min-w-0 flex-1`} data-testid={`input-product-${i}`} />
              <input type="number" min={0} step="0.01" value={p.price} onChange={(e) => set(i, { price: e.target.value })} placeholder="€" aria-label={t("Price in euros")} className={`${inputCls} !w-24 shrink-0`} data-testid={`input-product-price-${i}`} />
              {lines.length > 1 && <button type="button" onClick={() => onChange({ products: lines.filter((_, j) => j !== i) })} aria-label={t("Remove")} className="grid h-11 w-8 shrink-0 place-items-center"><X className="h-4 w-4" /></button>}
            </li>
          ))}
        </ul>
      </fieldset>
      {lines.length < MAX_LINES && <button type="button" onClick={() => onChange({ products: [...lines, { name: "", price: "" }] })} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary" data-testid="button-add-product"><Plus className="h-4 w-4" />{t("Add another product")}</button>}
      {LIVE && <p className="text-xs text-muted-foreground">{t("Only the shop, the InRaf team and you can see these pictures.")}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => void add(e.target.files?.[0])} data-testid="input-picture-file" />
    </div>
  );
}

export const picturesOf = (products: ProductLine[]) => products.filter((p) => p.image).map((p) => ({ product: p.name.trim(), url: p.image! }));

/** What the maker wrote about their products, for both sides of the contract. */
export function ApplicationCard({ c }: { c: Contract }) {
  const [pics, setPics] = useState<{ product: string; url: string }[]>([]);
  useEffect(() => {
    if (!LIVE) return;
    let on = true;
    void apiRequest<{ pictures?: { product: string; url: string }[] }>(`/requests/${c.id}/pictures`).then((r) => { if (on && r.pictures) setPics(r.pictures); }).catch(() => undefined);
    return () => { on = false; };
  }, [c.id]);
  const a = c.application;
  if (!a && !pics.length) return null;
  return (
    <Card testId="card-application">
      <p className="font-display text-lg font-bold">{t("What the maker wants to sell")}</p>
      {a?.brand && <p className="mt-1 font-semibold">{a.brand}</p>}
      {!!a?.products?.length && <ul className="mt-2 divide-y divide-border text-sm">{a.products.map((p, i) => <li key={i} className="flex justify-between gap-3 py-2"><span>{p.name}</span>{p.price ? <span className="tabular-nums">{eur(p.price)}</span> : null}</li>)}</ul>}
      {pics.length > 0 && <div className="mt-3 grid grid-cols-3 gap-2">{pics.map((p, i) => <img key={i} src={p.url} alt={p.product || t("Product picture")} className="aspect-square w-full rounded-2xl border border-border bg-white object-contain" />)}</div>}
    </Card>
  );
}
