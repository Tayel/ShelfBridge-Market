/** The space a maker picked, kept on this device until they send the request, so sign-in and the maker steps can use it. */
import type { ShopStyle } from "./types";

export interface CertificateLine { kind: string; number: string; issuer?: string; until?: string; image?: string }
export interface ProductLine { name: string; price: string; image?: string; category?: string; certificate?: CertificateLine }
export interface Chosen { shopId: string; slot: number; brand: string; registration?: string; restock?: string; products: ProductLine[]; at: number; style?: ShopStyle }
const KEY = "inraf-chosen-space";
const DAY = 86_400_000;

export function readChosen(shopId?: string): Chosen | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "null") as Chosen | null;
    return c && Date.now() - c.at < DAY && Array.isArray(c.products) && (!shopId || c.shopId === shopId) ? c : null;
  } catch { return null; }
}
export function saveChosen(c: Omit<Chosen, "at">) {
  const put = (x: object) => localStorage.setItem(KEY, JSON.stringify({ ...x, at: Date.now() }));
  // Pictures can be too big for this storage: keep the rest without them.
  try { put(c); } catch { try { put({ ...c, products: c.products.map((p) => ({ ...p, image: undefined, certificate: p.certificate && { ...p.certificate, image: undefined } })) }); } catch { /* storage unavailable */ } }
}
export const clearChosen = () => { try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ } };
