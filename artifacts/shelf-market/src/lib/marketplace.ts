/**
 * Stage 2 marketplace rules, shared by the browser demo and the server (like ops.ts): maker brand profiles with
 * a product taxonomy, exact shop pins for the street map, and monthly sales reports that a shop submits per shelf
 * and the maker confirms or disputes. Each module sits behind a feature switch (features.ts); the server checks
 * the switch, these rules don't.
 */
import { msg } from "../i18n/core";
import type { Holder, MakerProfile, SalesReport, SalesReportLine, Shop, State } from "./types";
import { DemoError, audit, notify } from "./ops";
import { contractStatus } from "./selectors";
import { isListed } from "./units";
import { nowIso, round2, uid } from "./util";

const fail = (m: string): never => { throw new DemoError(m); };

// ---------------------------------------------------------------- taxonomy

/** What makers make. Each kind belongs to one of the shop categories (data.ts CATEGORIES) that shops accept. */
export const MAKER_KINDS = [
  { id: "tinned-fish", label: msg("Tinned fish & preserves"), shop: "food" },
  { id: "honey-jam", label: msg("Honey & jams"), shop: "food" },
  { id: "olive-oil", label: msg("Olive oil & condiments"), shop: "food" },
  { id: "sweets", label: msg("Pastries & sweets"), shop: "food" },
  { id: "spices", label: msg("Spices, salt & herbs"), shop: "food" },
  { id: "coffee-tea", label: msg("Coffee & tea"), shop: "drinks" },
  { id: "soft-drinks", label: msg("Juices & soft drinks"), shop: "drinks" },
  { id: "wine", label: msg("Wine & port"), shop: "alcohol" },
  { id: "beer-spirits", label: msg("Craft beer & spirits"), shop: "alcohol" },
  { id: "soap", label: msg("Soap"), shop: "beauty" },
  { id: "skincare", label: msg("Skincare"), shop: "beauty" },
  { id: "candles", label: msg("Candles & home scent"), shop: "beauty" },
  { id: "ceramics", label: msg("Ceramics & tiles"), shop: "craft" },
  { id: "cork", label: msg("Cork goods"), shop: "craft" },
  { id: "jewellery", label: msg("Jewellery"), shop: "craft" },
  { id: "prints", label: msg("Prints, cards & stationery"), shop: "craft" },
  { id: "home-decor", label: msg("Home decor"), shop: "craft" },
  { id: "clothing", label: msg("Clothing"), shop: "textile" },
  { id: "accessories", label: msg("Bags & accessories"), shop: "textile" },
  { id: "home-textiles", label: msg("Home textiles"), shop: "textile" },
] as const;
export type MakerKind = (typeof MAKER_KINDS)[number]["id"];
export const makerKindLabel = (id: string) => MAKER_KINDS.find((k) => k.id === id)?.label ?? id;
/** The shop categories a maker's kinds fall under. */
export const shopCategoriesOf = (kinds: string[]) => [...new Set(kinds.map((k) => MAKER_KINDS.find((x) => x.id === k)?.shop).filter((x): x is (typeof MAKER_KINDS)[number]["shop"] => !!x))];

// ---------------------------------------------------------------- maker brand profiles

export interface MakerProfileInput {
  brand: string; tagline?: string; story: string; kinds: string[]; customers?: string; city?: string; country?: string;
  website?: string; instagram?: string; logo?: string;
}

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max) : "");

/** Save a maker's brand profile. Publishing needs a brand, a story and at least one kind, and the maker's consent. */
export function setMakerProfile(s: State, holderId: string, input: MakerProfileInput, publish: boolean, consent = false): void {
  const h: Holder = s.holders.find((x) => x.id === holderId) ?? fail("Maker not found.");
  if (h.seeded) fail("Sample makers are read-only.");
  const kinds = [...new Set((Array.isArray(input.kinds) ? input.kinds : []).filter((k) => MAKER_KINDS.some((x) => x.id === k)))].slice(0, 8);
  const website = clean(input.website, 200);
  if (website && !/^https:\/\/[^\s/$.?#][^\s]*\.[^\s]{2,}$/i.test(website)) fail("The website must start with https://");
  const instagram = clean(input.instagram, 31).replace(/^@/, "");
  if (instagram && !/^[A-Za-z0-9._]{1,30}$/.test(instagram)) fail("Write the Instagram name without spaces, e.g. lojadocorkt.");
  const logo = typeof input.logo === "string" && input.logo ? input.logo : undefined;
  if (logo && !logo.startsWith("data:image/") && !logo.startsWith("https://")) fail("The logo must be an image.");
  const p: MakerProfile = {
    brand: clean(input.brand, 80), tagline: clean(input.tagline, 120), story: clean(input.story, 1500), kinds,
    customers: clean(input.customers, 300), city: clean(input.city, 60), country: clean(input.country, 2).toUpperCase(),
    website: website || undefined, instagram: instagram || undefined, logo,
    published: false, publishedAt: h.profile?.publishedAt, updatedAt: nowIso(),
  };
  if (!p.brand) fail("Enter your brand name.");
  if (publish) {
    if (p.story.length < 40) fail("Tell shops a little more about your brand (at least 40 characters).");
    if (!kinds.length) fail("Choose at least one thing you make.");
    if (!consent && !h.profile?.published) fail("Confirm that this profile will be public.");
    p.published = true;
    p.publishedAt ??= nowIso();
  }
  const was = h.profile?.published;
  h.profile = p;
  audit(s, "Token holder", publish ? (was ? "maker.profile.updated" : "maker.profile.published") : was ? "maker.profile.unpublished" : "maker.profile.saved", h.id, p.brand);
}

/** Published profiles, newest first. */
export const publishedMakers = (s: State) => s.holders.filter((h) => h.profile?.published).sort((a, b) => (b.profile!.publishedAt ?? "").localeCompare(a.profile!.publishedAt ?? ""));

/** Approved shops that accept at least one of the maker's kinds, best match first. Not a sales promise. */
export function shopsForMaker(s: State, h: Holder): Shop[] {
  const cats = shopCategoriesOf(h.profile?.kinds ?? []);
  if (!cats.length) return [];
  const city = h.profile?.city?.toLowerCase();
  return s.shops
    .filter((x) => isListed(x) && cats.some((c) => x.categories.includes(c)))
    .map((x) => ({ x, score: cats.filter((c) => x.categories.includes(c)).length + (city && x.city.toLowerCase() === city ? 2 : 0) }))
    .sort((a, b) => b.score - a.score || a.x.name.localeCompare(b.x.name))
    .map((r) => r.x);
}

// ---------------------------------------------------------------- shop pins for the street map

/** Place a shop's pin, or remove it (lat = null). Coordinates are rounded to about a metre. */
export function setShopPin(s: State, shopId: string, lat: number | null, lng: number | null): void {
  const shop = s.shops.find((x) => x.id === shopId) ?? fail("Store not found.");
  if (shop.seeded) fail("Seeded sample stores are read-only.");
  if (lat === null || lng === null) { delete shop.listing.geo; audit(s, "Store owner", "store.pin.removed", shopId, shop.name); return; }
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85 || Math.abs(lng) > 180) fail("That isn't a place on the map.");
  shop.listing.geo = [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5];
  audit(s, "Store owner", "store.pin.set", shopId, `${shop.name}: ${shop.listing.geo.join(", ")}`);
}

/** Shops with an exact pin placed by their owner (sample stores carry approximate ones). */
export const pinnedShops = (shops: Shop[]) => shops.filter((x) => !x.seeded && x.listing.geo);

// ---------------------------------------------------------------- monthly sales reports

export const monthOf = (iso: string) => iso.slice(0, 7);
const thisMonth = () => monthOf(nowIso());
const monthOk = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

/** What InRaf recorded for a shelf in a month: paid orders (online and till), per product. */
export function recordedSales(s: State, tokenId: string, month: string) {
  const out = new Map<string, { units: number; revenue: number }>();
  for (const o of s.orders) {
    if (o.tokenId !== tokenId || o.payment !== "captured" || monthOf(o.capturedAt ?? o.createdAt) !== month) continue;
    const r = out.get(o.listingId) ?? { units: 0, revenue: 0 };
    r.units += o.qty; r.revenue = round2(r.revenue + o.subtotal + o.tax);
    out.set(o.listingId, r);
  }
  return out;
}

/** The latest report for a shelf and month that still counts (a disputed one can be replaced). */
export function reportFor(s: State, tokenId: string, month: string): SalesReport | undefined {
  const all = s.salesReports.filter((r) => r.tokenId === tokenId && r.month === month);
  // At most one report per shelf and month is not disputed; that one counts. Otherwise the latest disputed one.
  return all.find((r) => r.status !== "disputed") ?? all[all.length - 1];
}

/** A draft for the form: every product on the shelf, pre-filled with what InRaf recorded. */
export function draftSalesReport(s: State, tokenId: string, month: string): SalesReportLine[] {
  const rec = recordedSales(s, tokenId, month);
  return s.listings.filter((l) => l.tokenId === tokenId && l.status !== "draft").map((l) => {
    const r = rec.get(l.id) ?? { units: 0, revenue: 0 };
    return { listingId: l.id, name: l.name, sku: l.sku, units: r.units, revenue: r.revenue, recordedUnits: r.units, recordedRevenue: r.revenue };
  });
}

/** The shop reports a month of sales for one shelf. Units can't be below what InRaf already recorded. */
export function submitSalesReport(s: State, tokenId: string, month: string, lines: { listingId: string; units: number; revenue: number }[], note: string, by: string): string {
  const t = s.tokens.find((x) => x.id === tokenId) ?? fail("Shelf not found.");
  if (!monthOk(month)) fail("Choose a month.");
  if (month > thisMonth()) fail("You can't report a month that hasn't started.");
  const c = s.contracts.find((x) => x.id === t.contractId) ?? fail("Sales can be reported once the rental agreement is signed.");
  if (contractStatus(c) === "awaiting") fail("Sales can be reported once the rental agreement is signed.");
  if (month < monthOf(c.createdAt)) fail("That month is before this rental started.");
  const prev = reportFor(s, tokenId, month);
  if (prev && prev.status !== "disputed") fail(prev.status === "confirmed" ? "This month is already confirmed by the maker." : "This month is already reported and waiting for the maker.");
  const draft = draftSalesReport(s, tokenId, month);
  const out: SalesReportLine[] = draft.map((d) => {
    const got = (Array.isArray(lines) ? lines : []).find((x) => x && x.listingId === d.listingId);
    const units = Math.round(Number(got?.units ?? d.units));
    const revenue = round2(Number(got?.revenue ?? d.revenue));
    if (!Number.isFinite(units) || units < 0 || units > 100000) fail(`Check the units for ${d.name}.`);
    if (!Number.isFinite(revenue) || revenue < 0 || revenue > 10_000_000) fail(`Check the takings for ${d.name}.`);
    if (units < d.recordedUnits) fail(`${d.name}: InRaf already recorded ${d.recordedUnits} sold this month, so the report can't be lower.`);
    if (units > 0 && revenue === 0) fail(`${d.name}: enter what those ${units} sold for.`);
    return { ...d, units, revenue };
  });
  if (!out.length) fail("There are no products on this shelf to report.");
  const r: SalesReport = {
    id: uid("srp"), ref: `SRP-${tokenId.slice(-4).toUpperCase()}-${month}${prev ? `-${s.salesReports.filter((x) => x.tokenId === tokenId && x.month === month).length + 1}` : ""}`,
    shopId: t.shopId, tokenId, holderId: t.holderId, contractId: c.id, month, lines: out, note: clean(note, 500) || undefined,
    status: "submitted", submittedAt: nowIso(), submittedBy: clean(by, 120) || "Store owner",
    replaces: prev?.id,
  };
  s.salesReports.push(r);
  const units = out.reduce((a, l) => a + l.units, 0);
  audit(s, "Store owner", "sales.report.submitted", r.ref, `${month}: ${units} units across ${out.length} products`);
  notify(s, "holder", "Monthly sales report to check", `The shop reported ${units} units sold in ${month}. Please confirm or dispute it.`, `/dashboard?tab=sales`);
  return r.id;
}

/** The maker confirms the report, or disputes it with a reason (the shop can then send a corrected one). */
export function decideSalesReport(s: State, id: string, confirm: boolean, note: string): void {
  const r = s.salesReports.find((x) => x.id === id) ?? fail("Report not found.");
  if (r.status !== "submitted") fail(`This report is already ${r.status}.`);
  const why = clean(note, 500);
  if (!confirm && why.length < 5) fail("Say what looks wrong, so the shop can correct it.");
  r.status = confirm ? "confirmed" : "disputed";
  r.decidedAt = nowIso(); r.decisionNote = why || undefined;
  audit(s, "Token holder", confirm ? "sales.report.confirmed" : "sales.report.disputed", r.ref, why || "confirmed");
  notify(s, "owner", confirm ? "Sales report confirmed" : "Sales report disputed", confirm ? `${r.ref} for ${r.month} was confirmed by the maker.` : `${r.ref} for ${r.month} was disputed: ${why}. You can send a corrected report.`, `/owner-dashboard?tab=orders`);
}

/** Totals of a report. */
export const reportTotals = (r: Pick<SalesReport, "lines">) => ({
  units: r.lines.reduce((a, l) => a + l.units, 0), revenue: round2(r.lines.reduce((a, l) => a + l.revenue, 0)),
  extraUnits: r.lines.reduce((a, l) => a + l.units - l.recordedUnits, 0),
});
