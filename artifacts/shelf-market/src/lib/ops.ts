/**
 * Pure demo business logic. Every function mutates a draft copy of the latest
 * state and throws DemoError when a guard fails. Nothing here touches a server,
 * a payment provider, an e-signature service or a bank.
 */
import { msg } from "../i18n/core";
import { FEATURES, featureOn } from "./features";
import type {
  Contract, ContractModel, ContractSnapshot, ContractVersion, Delivery, Holder, OpsActor, OpsCase, OpsStatus, StockMovement, LedgerEntry, LedgerType, Listing, Order, OwnerRequest, PlanId, RentInvoice,
  Application, RentalTerms, Role, Shop, ShopListing, ShopPhoto, ShopStyle, State, Token, VersionKind,
} from "./types";
import {
  awaitingVersion, contractOfToken, contractStatus, executedVersion, invoiceStatus, isExpired, lateFeeFor,
  listingBlockReason, reservedQty, shelfBlockReason, shelfLabel, shelfUnits, takenSlots,
} from "./selectors";
import { CATEGORIES, CUSTOMER_SERVICE_FEE, EXPIRING_WINDOW_DAYS, PLATFORM_COMMISSION_PCT, countryName, demoTaxFor } from "./data";
import { addDays, addMonths, nowIso, round2, today, uid } from "./util";
import { CURRENT_TEMPLATE, OFFER_VALIDITY_CHOICES, OFFER_VALID_DAYS, buildAgreement, longDate, offerNoOf } from "./agreement";
import { FEE_PCT_RANGE, MIN_FEE_RANGE, PRICING_EDITION, amendedFee, pricingOf, renewalFee, serviceFeeFor } from "./pricing";
import { buildSpots, freeSlots, heldSlots, isListed, spotInfo, syncFromSpots, unitAt, unitsOf, type SpotInput } from "./units";
import { placeOf } from "./opportunities";
import { cleanCertificate, lapseChecks } from "./trust";
import { PLANS, PLAN_IDS, PLAN_PRICE_RANGE, planFor, planOf, planPrice, rentalsHeld, roomLeft } from "./plans";

export class DemoError extends Error {}
export function fail(m: string): never { throw new DemoError(m); }

export const YOU_HOLDER = "h-you";
export const ROLE_LABEL: Record<Role, string> = { owner: msg("Store owner"), holder: msg("Token holder"), customer: msg("Customer"), admin: msg("Platform admin") };

// ---------- infra ----------
const nextRef = (s: State, p: string) => { s.seq += 1; return `${p}-${String(s.seq).padStart(5, "0")}`; };

export function audit(s: State, actor: string, action: string, ref: string, detail: string) {
  s.audit.push({ id: uid("aud"), at: nowIso(), actor, action, ref, detail });
}
export function notify(s: State, role: Role, title: string, body: string, link?: string) {
  s.notifications.push({ id: uid("ntf"), at: nowIso(), role, title, body, link, read: false });
}
/** A notice for one shop's owner, addressed here because scheduled jobs have no signed-in person to work it out from. */
function notifyShop(s: State, shop: Shop, title: string, body: string, link?: string) {
  notify(s, "owner", title, body, link);
  if (shop.ownerUserId) s.notifications[s.notifications.length - 1].userIds = [`u:${shop.ownerUserId}`];
}
/** A shop's first agreement puts it on Starter unless the owner chose a plan, at the price shown when the offer was made. */
function ensurePlan(s: State, shop: Shop) {
  if (!shop.seeded) shop.plan ??= { id: "starter", monthly: planPrice(pricingOf(s), "starter"), since: nowIso() };
}
function ledger(s: State, e: Omit<LedgerEntry, "id" | "seq" | "at" | "financial"> & { financial?: boolean }) {
  s.seq += 1;
  s.ledger.push({ financial: true, ...e, id: `LED-${String(s.seq).padStart(6, "0")}`, seq: s.seq, at: nowIso(), amount: round2(e.amount) });
}

export const shopOf = (s: State, id: string) => s.shops.find((x) => x.id === id) ?? fail("Store not found.");
const tokenOf = (s: State, id: string) => s.tokens.find((x) => x.id === id) ?? fail("Shelf token not found.");
export const contractOf = (s: State, id: string) => s.contracts.find((x) => x.id === id) ?? fail("Contract not found.");
const listingOf = (s: State, id: string) => s.listings.find((x) => x.id === id) ?? fail("Product not found.");
const orderOf = (s: State, id: string) => s.orders.find((x) => x.id === id) ?? fail("Order not found.");
export const holderOf = (s: State, id: string): Holder =>
  s.holders.find((h) => h.id === id) ?? { id, name: "Unknown holder", kind: "individual", country: "", registration: "—", verification: "not-started", seeded: false };

// ---------- defaults ----------
export function defaultTerms(country: string): RentalTerms {
  return {
    months: 6, deposit: 0, taxRate: demoTaxFor(country), renewal: "manual", lateFeePct: 5, graceDays: 7,
    maintenance: "Store owner keeps the shelf installed, safe and clean. Token holder replenishes, arranges and removes own goods.",
    liability: "Token holder bears risk for its products (damage, loss, expiry, prohibited goods, unsold stock) unless caused by the store owner's negligence.",
    display: "Products stay within the shelf footprint. Pricing is set by the token holder. Expired or recalled goods are removed within 48 hours.",
    dispute: "Parties first try good-faith resolution via the platform within 14 days, then a mediator agreed by both.",
    noticeDays: 30,
    governingLaw: `The laws of ${countryName(country)}. Disputes not settled by mediation go to the competent courts of the city where the store is located.`,
  };
}

export function defaultListing(): ShopListing {
  return {
    shelfType: "eye-level", footTraffic: 0, features: [], instantBook: false, pricing: "fixed", salesSharePct: 0,
    cancellation: "moderate", access: "open", responseRate: 100, responseHours: 24, ownerSince: new Date().getFullYear(),
    sellsWell: "", nearby: [],
  };
}

export function shopDefaults(p: Partial<Shop> & { id: string }): Shop {
  const country = p.country ?? "PT";
  return {
    name: "Untitled shop", city: "", location: "", business: "4711", width: 4, depth: 4, bricks: [0], tiers: 2, price: 30,
    categories: ["food"], restrictions: [], seeded: false, hue: 12,
    address: p.location ?? "", registration: "DEMO-REG-0000", ownerName: "You (demo owner)", status: "approved",
    shelf: { widthCm: 90, heightCm: 35, depthCm: 40, capacity: 40 }, floorNote: "Spot and tier shown on the shop floor plan.",
    createdAt: nowIso(),
    ...p,
    country,
    // A security deposit of one month's rent by default, so the store owner is covered for damage or unpaid rent.
    terms: { ...defaultTerms(country), deposit: p.price ?? 30, ...(p.terms ?? {}) },
    listing: { ...defaultListing(), ...(p.listing ?? {}) },
    photos: Array.isArray(p.photos) ? p.photos : [],
  } as Shop;
}

/** Monthly fixed rent of a shelf: none when the shop is paid only by a share of sales. */
export const rentOf = (shop: Shop, slot?: number) => (shop.listing.pricing === "share" ? 0 : (slot === undefined ? undefined : unitAt(shop, slot)?.price) ?? shop.price);

// ---------- stores ----------
export type ShopInput = Pick<Shop, "name" | "country" | "city" | "location" | "business" | "width" | "depth" | "bricks" | "tiers" | "price" | "categories" | "restrictions" | "hue"> & Partial<Pick<Shop, "venue" | "place">> & {
  listing?: Partial<ShopListing>; months?: number; photos?: ShopPhoto[]; spaces?: SpotInput[]; style?: ShopStyle;
};

/** Makers need to see both the shop and the actual shelf before they rent. */
function checkPhotos(photos: ShopPhoto[]) {
  if (photos.length > 8) fail("Add up to 8 photos.");
  if (!photos.some((p) => p.kind === "front")) fail("Add a photo of the shop front.");
  if (!photos.some((p) => p.kind === "shelf")) fail("Add at least one photo of the shelf you're renting out.");
}

export function createShop(s: State, input: ShopInput): string {
  if (!input.name.trim()) fail("Shop name is required.");
  if (input.bricks.length === 0) fail("Raise at least one shelf spot.");
  if (input.place !== undefined && !(VENUES as readonly string[]).includes(input.place)) fail("Unknown kind of place.");
  const L = input.listing;
  if (L && (L.pricing === "share" || L.pricing === "hybrid") && !(L.salesSharePct! > 0 && L.salesSharePct! <= 50)) fail("Share of sales must be between 1% and 50%.");
  const id = uid("shop");
  checkPhotos(input.photos ?? []);
  const { listing, months } = input;
  // Only these fields come from the owner; anything else sent along (a status, a plan) is ignored.
  const { name, country, city, location, business, width, depth, bricks, tiers, price, categories, restrictions, hue, venue, place, photos } = input;
  const rest = { name, country, city, location, business, width, depth, bricks, tiers, price, categories, restrictions, hue, venue, place, photos };
  const base = shopDefaults({ id, country: input.country, price: input.price });
  s.shops.push(shopDefaults({ ...rest, id, listing: { ...base.listing, ...listing }, terms: { ...base.terms, months: months ?? base.terms.months }, seeded: false, status: "pending", address: `${input.location}, ${input.city}`, registration: `DEMO-${input.country}-${Math.floor(1000 + Math.random() * 8999)}` }));
  const made = shopOf(s, id);
  if (input.style !== undefined) made.style = styleOk(input.style);
  if (input.spaces) {
    made.spaces = buildSpots(placeOf(made), input.spaces, { fail });
    if (!unitsOf(made).length) fail("Offer at least one space.");
    syncFromSpots(made);
  }
  audit(s, ROLE_LABEL.owner, "store.submitted", id, `${input.name} submitted for platform approval`);
  notify(s, "admin", "New store awaiting approval", `${input.name} (${input.city}) was submitted.`, "/admin?tab=stores");
  notify(s, "owner", "Store submitted", `${input.name} is waiting for InRaf approval.`, `/owner-dashboard/shops/${id}`);
  return id;
}

export function updateShop(s: State, id: string, patch: Partial<Pick<Shop, "name" | "address" | "registration" | "ownerName" | "price" | "floorNote" | "shelf" | "terms" | "city" | "photos" | "hours">>) {
  const shop = shopOf(s, id);
  if (shop.seeded) fail("Seeded sample stores are read-only.");
  // Shops listed before photos were required can keep saving other details until they add some.
  if (patch.photos && (patch.photos.length || shop.photos.length)) checkPhotos(patch.photos);
  if (patch.shelf && (patch.shelf.capacity < 1 || patch.shelf.widthCm < 10 || patch.shelf.heightCm < 10 || patch.shelf.depthCm < 10)) fail("Shelf dimensions must be at least 10 cm and capacity at least 1 unit.");
  if (patch.name !== undefined && !String(patch.name).trim()) fail("Shop name is required.");
  if (patch.price !== undefined && patch.price <= 0) fail("Rent must be above zero.");
  if (patch.hours !== undefined && patch.hours.length > 120) fail("Keep opening hours under 120 characters.");
  if (patch.terms && (patch.terms.months < 1 || patch.terms.months > 36)) fail("Duration must be 1–36 months.");
  const before = structuredClone(shop);
  // Only these fields can be changed here: never the approval, the plan, InRaf's checks or who owns the shop.
  for (const k of SHOP_FIELDS) if (patch[k] !== undefined && !(k === "price" && shop.spaces)) Object.assign(shop, { [k]: patch[k] });
  lapseChecks(before, shop);
  audit(s, ROLE_LABEL.owner, "store.updated", id, "Store and shelf details updated (existing contract versions unchanged)");
}

const SHOP_FIELDS = ["name", "address", "registration", "ownerName", "price", "floorNote", "shelf", "terms", "city", "photos", "hours"] as const;
const STYLES: readonly string[] = ["pt", "hu", "tr", "eg", "ae"];
const styleOk = (v: unknown): ShopStyle => (STYLES.includes(v as string) ? (v as ShopStyle) : fail("Unknown shop style."));

/** The owner's space editor: which spots are for rent, at what rent and size, plus the name on the sign. */
export function updateSpaces(s: State, id: string, a: { spaces?: SpotInput[]; style?: ShopStyle; name?: string }) {
  const shop = shopOf(s, id);
  if (shop.seeded) fail("Seeded sample stores are read-only.");
  const before = structuredClone(shop);
  if (a.name !== undefined) { if (typeof a.name !== "string" || !a.name.trim() || a.name.length > 80) fail("Add the shop's name (up to 80 characters)."); shop.name = a.name.trim(); }
  if (a.style !== undefined) shop.style = styleOk(a.style);
  if (a.spaces) {
    const held = heldSlots(s, id);
    if (!shop.spaces && held.size) fail("Your shelves are rented or requested. You can set up your space here when those end.");
    shop.spaces = buildSpots(placeOf(shop), a.spaces, { prev: shop.spaces, held, used: s.tokens.filter((x) => x.shopId === id).map((x) => x.slot), fail });
    syncFromSpots(shop);
  }
  lapseChecks(before, shop);
  audit(s, ROLE_LABEL.owner, "store.spaces", id, `Spaces updated: ${unitsOf(shop).length} units on offer (existing contract versions unchanged)`);
}

/** Take a shop off InRaf without deleting anything. Refused while someone rents there or has asked to. */
export function closeShop(s: State, id: string) {
  const shop = shopOf(s, id);
  if (shop.seeded) fail("Seeded sample stores are read-only.");
  if (shop.closedAt) fail("This shop is already closed.");
  const held = s.tokens.filter((x) => x.shopId === id && !x.released);
  const asked = held.filter((x) => { const c = contractOfToken(s, x.id); return !!c && contractStatus(c) === "awaiting"; });
  if (held.length > asked.length) fail("You can't close this shop while a maker is renting there. Close it when the rental ends.");
  if (asked.length) fail("You can't close this shop while a maker's request is open. Answer the request first.");
  shop.closedAt = nowIso();
  audit(s, ROLE_LABEL.owner, "store.closed", id, `${shop.name} closed by its owner; the record is kept`);
}
export function reopenShop(s: State, id: string) {
  const shop = shopOf(s, id);
  if (!shop.closedAt) fail("This shop is already open.");
  shop.closedAt = undefined;
  audit(s, ROLE_LABEL.owner, "store.reopened", id, `${shop.name} opened again by its owner`);
}

export function setShopStatus(s: State, id: string, status: Shop["status"], note: string) {
  const shop = shopOf(s, id);
  if (shop.status === status) fail(`Store is already ${status}.`);
  shop.status = status; shop.statusNote = note || undefined;
  audit(s, ROLE_LABEL.admin, `store.${status}`, id, `${shop.name}: ${note || "no note"}`);
  notify(s, "owner", `Store ${status}`, `${shop.name} is now ${status}.${note ? ` Note: ${note}` : ""}`, `/owner-dashboard/shops/${id}`);
  if (status === "suspended") {
    notify(s, "holder", "Store suspended", `Sales on shelves at ${shop.name} are blocked while it is suspended.`, "/dashboard");
  }
}

export function deleteShop(s: State, id: string) {
  const shop = shopOf(s, id);
  if (shop.seeded) fail("Seeded sample stores can't be removed.");
  if (s.tokens.some((t) => t.shopId === id)) fail("This store has shelf rentals on record and can't be removed.");
  s.shops = s.shops.filter((x) => x.id !== id);
  audit(s, ROLE_LABEL.owner, "store.removed", id, shop.name);
}

// ---------- contracts ----------
function snapshot(s: State, shop: Shop, token: Token, holder: Holder, start: string, months: number, rent: number, terms?: RentalTerms & Pick<ContractSnapshot["terms"], "pricing" | "salesSharePct">): ContractSnapshot {
  const t = terms ?? shop.terms;
  // New requests take the listing's pricing; new versions keep what the signed version had.
  const pricing = terms ? terms.pricing ?? "fixed" : shop.listing.pricing;
  const salesSharePct = pricing === "fixed" ? 0 : terms ? terms.salesSharePct ?? 0 : shop.listing.salesSharePct;
  const unit = unitAt(shop, token.slot);
  const spec = unit ? { widthCm: unit.spot.size.w, heightCm: unit.spot.size.h, depthCm: unit.spot.size.d, capacity: shop.shelf.capacity } : shop.shelf;
  return JSON.parse(JSON.stringify({
    store: { id: shop.id, name: shop.name, address: shop.address || `${shop.location}, ${shop.city}`, city: shop.city, country: shop.country, registration: shop.registration, ownerName: shop.ownerName },
    shelf: {
      tokenId: token.id, slot: token.slot, label: shelfLabel(shop, token.slot), count: 1, spec,
      areaCm2: round2(spec.widthCm * spec.depthCm),
      floorNote: unit ? unitNote(shop, unit) : `${shop.floorNote} Spot ${Math.floor(token.slot / shop.tiers) + 1}, tier ${(token.slot % shop.tiers) + 1}.`,
      categories: shop.categories, restrictions: shop.restrictions,
    },
    holder: { id: holder.id, name: holder.name, kind: holder.kind, registration: holder.registration },
    terms: { ...t, months, monthlyRent: rent, start, end: addMonths(start, months), paymentFrequency: "monthly", pricing, salesSharePct },
  })) as ContractSnapshot;
}

/** Where a unit is, in the words that go into the agreement. */
const unitNote = (shop: Shop, u: NonNullable<ReturnType<typeof unitAt>>) =>
  `${spotInfo(placeOf(shop), u.spot.id)?.label ?? "Shelf"}${u.of > 1 ? `, unit ${u.n} of ${u.of}` : ""}, as shown in the shop's list of spaces.`;

export interface ContractOfferInput { monthlyRent?: number; sharePct?: number; note?: string }

/** The terms a contract would freeze for a model and an offer, checked against the listing. */
/** The shortest rental this maker can ask for. A shop can let a maker's first one be a single month. */
export const leastMonths = (s: State, shop: Shop, holderId: string, except?: string) =>
  shop.trust?.trial && !s.contracts.some((c) => c.shopId === shop.id && c.holderId === holderId && c.id !== except && c.versions.some((v) => v.status === "executed")) ? 1 : shop.terms.months;

function offerTerms(shop: Shop, slot: number, model: ContractModel, months: number, offer: ContractOfferInput | undefined, least = shop.terms.months) {
  if (!Number.isInteger(months) || months < least) fail(`${shop.name} rents shelves for at least ${least} months.`);
  if (months > 36) fail("Rentals can run for up to 36 months.");
  if (model === "consignment") {
    const pct = Math.round(offer?.sharePct ?? (shop.listing.salesSharePct || 15));
    if (!(pct >= 1 && pct <= 50)) fail("The store's commission must be between 1% and 50% of each sale.");
    return { rent: 0, sharePct: pct, terms: { ...shop.terms, pricing: "share" as const, salesSharePct: pct } };
  }
  const listed = rentOf(shop, slot);
  const rent = offer?.monthlyRent !== undefined ? round2(offer.monthlyRent) : listed;
  if (shop.listing.pricing !== "share" && !(rent > 0)) fail("Offer a monthly rent above zero.");
  if (rent > 100_000) fail("That rent is too high to be right.");
  const sharePct = shop.listing.pricing === "fixed" ? 0 : shop.listing.salesSharePct;
  return { rent, sharePct, terms: undefined };
}

/** The optional brand and product lines of a request, trimmed to what the shop needs to read. */
function cleanApplication(a: Application | undefined): Application | undefined {
  const brand = String(a?.brand ?? "").trim().slice(0, 60) || undefined;
  if (Array.isArray(a?.products) && a.products.some((p) => !String(p?.name ?? "").trim() && (Number(p?.price) > 0 || p?.certificate))) fail("Give each product a name, or remove it.");
  const products = (Array.isArray(a?.products) ? a.products : []).slice(0, 8)
    .map((p) => ({ name: String(p?.name ?? "").trim().slice(0, 80), price: Number(p?.price) > 0 ? round2(Math.min(Number(p.price), 1_000_000)) : undefined, category: CATEGORIES.some((x) => x.id === p?.category) ? p.category : undefined, certificate: cleanCertificate(p?.certificate) })).filter((p) => p.name);
  const registration = String(a?.registration ?? "").trim().slice(0, 60) || undefined, restock = String(a?.restock ?? "").trim().slice(0, 160) || undefined;
  return brand || products.length || registration || restock ? { brand, registration, restock, products: products.length ? products : undefined } : undefined;
}

export function requestContract(s: State, a: { shopId: string; slot: number; holderId: string; start: string; months?: number; model?: ContractModel; offer?: ContractOfferInput; /** the rent the maker was shown */ expectRent?: number; application?: Application }): string {
  const shop = shopOf(s, a.shopId);
  if (!isListed(shop)) fail("This store isn't approved for rentals right now.");
  if (takenSlots(s, shop.id).has(a.slot)) fail("That shelf was just requested by someone else. Pick another.");
  if (!freeSlots(s, shop).includes(a.slot)) fail(shop.spaces ? "This space isn't for rent any more. Pick another." : "That shelf doesn't exist.");
  if (a.expectRent !== undefined && a.expectRent !== rentOf(shop, a.slot)) fail("The rent for this space has just changed. Check the new rent and ask again.");
  if (!a.start || a.start < today()) fail("Start date can't be in the past.");
  const holder = holderOf(s, a.holderId);
  const model: ContractModel = a.model === "consignment" ? "consignment" : "rental";
  const application = cleanApplication(a.application);
  // The business number goes on the maker's own record too, so this agreement and later versions name it.
  if (application?.registration && !holder.seeded) holder.registration = application.registration;
  const months = a.months ?? shop.terms.months;
  const { rent, sharePct, terms } = offerTerms(shop, a.slot, model, months, a.offer, leastMonths(s, shop, holder.id));
  // The listing's own terms can be booked instantly; anything else is a proposal the owner has to accept.
  const asListed = model === "rental" && rent === rentOf(shop, a.slot);
  const tokenId = uid("tok"); const contractId = uid("ctr");
  const token: Token = { id: tokenId, shopId: shop.id, slot: a.slot, stage: "A", rent, createdAt: nowIso(), holderId: holder.id, contractId, sold: 0, revenue: 0, sales: [] };
  s.tokens.push(token);
  const v: ContractVersion = { v: 1, kind: "original", createdAt: nowIso(), snapshot: snapshot(s, shop, token, holder, a.start, months, rent, terms), status: "awaiting" };
  // InRaf's service fee is frozen with the terms, so the maker sees it in the offer before accepting.
  v.snapshot.terms.serviceFee = serviceFeeFor(s, holder.id, rent, contractId);
  const c: Contract = {
    id: contractId, ref: nextRef(s, "CTR"), tokenId, shopId: shop.id, holderId: holder.id, versions: [v], createdAt: nowIso(), model,
    offers: [{ by: "holder", monthlyRent: rent, months, sharePct, note: a.offer?.note?.trim().slice(0, 500) || undefined, at: nowIso() }],
    application,
  };
  s.contracts.push(c);
  audit(s, ROLE_LABEL.holder, "contract.requested", c.ref, `${holder.name} requested ${shelfLabel(shop, a.slot)} at ${shop.name} (${model}${asListed ? ", listed terms" : `, offer ${model === "consignment" ? `${sharePct}% commission` : `${rent}/mo`}`}), v1 snapshot frozen`);
  if (shop.listing.instantBook && asListed && (shop.seeded || roomLeft(s, shop, c.id) > 0)) {
    // Instant book: the owner agreed to the standard terms when listing, so their side is recorded now.
    v.ownerSig = { name: shop.ownerName, at: nowIso(), via: "instant" };
    issueOffer(c, v, OFFER_VALID_DAYS);
    audit(s, "System", "contract.instant_book", c.ref, `${shop.name} uses Instant book; owner pre-agreement recorded on v1`);
  }
  const what = model === "consignment" ? `a consignment placement (${sharePct}% commission)` : asListed ? shelfLabel(shop, a.slot) : `${shelfLabel(shop, a.slot)} with an offer of ${rent}/month`;
  notify(s, "owner", asListed ? "New shelf rental request" : "New shelf offer", `${holder.name} requested ${what} at ${shop.name}. Accept by signing, or send a counter-offer.`, `/contracts/${c.id}`);
  notify(s, "admin", "Contract awaiting approval", `${c.ref} for ${shop.name} needs platform review.`, `/contracts/${c.id}`);
  notify(s, "holder", "Contract created", `${c.ref} is waiting for admin approval and both signatures.`, `/contracts/${c.id}`);
  return c.id;
}

/**
 * Counter-offer before anyone has signed the first version: the new terms replace the unsigned v1 (nothing signed
 * is ever changed), any signatures or platform approval on it are cleared, and the other side is told.
 */
export function counterOffer(s: State, contractId: string, by: "holder" | "owner", a: { monthlyRent?: number; months: number; sharePct?: number; note?: string }) {
  const c = contractOf(s, contractId);
  if (c.terminatedAt) fail("This contract was terminated.");
  if (c.versions.length !== 1 || c.versions[0].status !== "awaiting") fail("Offers can only change before the first version is signed. Use an amendment instead.");
  const v = c.versions[0];
  if (v.ownerSig && v.holderSig) fail("Both sides have already signed.");
  const shop = shopOf(s, c.shopId); const token = tokenOf(s, c.tokenId);
  const model: ContractModel = c.model ?? "rental";
  const { rent, sharePct, terms } = offerTerms(shop, token.slot, model, a.months, { monthlyRent: a.monthlyRent, sharePct: a.sharePct }, leastMonths(s, shop, c.holderId, c.id));
  const last = (c.offers ?? []).at(-1);
  if (last && last.monthlyRent === rent && last.months === a.months && last.sharePct === sharePct) fail("That's the same as the current offer. Sign it to accept.");
  v.snapshot = snapshot(s, shop, token, holderOf(s, c.holderId), v.snapshot.terms.start, a.months, rent, terms);
  v.snapshot.terms.serviceFee = serviceFeeFor(s, c.holderId, rent, c.id);
  v.ownerSig = undefined; v.holderSig = undefined; v.adminApproval = undefined; v.offer = undefined; v.acceptance = undefined;
  token.rent = rent;
  c.offers = [...(c.offers ?? []), { by, monthlyRent: rent, months: a.months, sharePct, note: a.note?.trim().slice(0, 500) || undefined, at: nowIso() }];
  const terms_ = model === "consignment" ? `${sharePct}% commission` : `${rent}/month`;
  audit(s, ROLE_LABEL[by], "contract.counter_offer", c.ref, `${by} proposed ${terms_} for ${a.months} months${a.note ? `: ${a.note}` : ""}`);
  const other = by === "holder" ? "owner" : "holder";
  notify(s, other, "Counter-offer received", `${c.ref}: ${terms_} for ${a.months} months. Accept by signing, or reply with your own offer.`, `/contracts/${c.id}`);
  return c.id;
}

function versionToAct(c: Contract) {
  if (c.terminatedAt) fail("This contract was terminated.");
  return awaitingVersion(c) ?? fail("There is no version awaiting signatures.");
}

export function approveContract(s: State, contractId: string, name: string) {
  const c = contractOf(s, contractId); const v = versionToAct(c);
  if (v.adminApproval) fail("Admin approval is already recorded for this version.");
  if (!name.trim()) fail("Type the reviewer name.");
  v.adminApproval = { name: name.trim(), at: nowIso(), via: "ui" };
  audit(s, ROLE_LABEL.admin, "contract.approved", `${c.ref} v${v.v}`, `Approved by ${name.trim()}`);
  const ready = v.offer && !v.holderSig;
  notify(s, "holder", "Contract approved by platform", ready ? `${c.ref} v${v.v} passed InRaf's review. Offer ${v.offer!.no} is ready for you to accept by ${longDate(v.offer!.validUntil)}.` : `${c.ref} v${v.v} passed InRaf's review.`, `/contracts/${c.id}`);
  notify(s, "owner", "Contract approved by platform", ready ? `${c.ref} v${v.v} passed InRaf's review. Your offer is with the renter for acceptance.` : `${c.ref} v${v.v} passed InRaf's review. Issue your formal offer to the renter.`, `/contracts/${c.id}`);
  maybeExecute(s, c, v);
}

export function rejectVersion(s: State, contractId: string, reason: string) {
  const c = contractOf(s, contractId); const v = versionToAct(c);
  v.status = "void"; v.note = `Rejected by admin: ${reason || "no reason given"}`;
  audit(s, ROLE_LABEL.admin, "contract.rejected", `${c.ref} v${v.v}`, v.note);
  notify(s, "holder", "Contract version rejected", `${c.ref} v${v.v}: ${reason || "no reason"}`, `/contracts/${c.id}`);
  notify(s, "owner", "Contract version rejected", `${c.ref} v${v.v}: ${reason || "no reason"}`, `/contracts/${c.id}`);
  if (!executedVersion(c)) releaseToken(s, c, "Initial version rejected");
}

/** Record the formal offer on a version: its number, validity and the fingerprint of the exact text offered. */
function issueOffer(c: Contract, v: ContractVersion, days: number) {
  v.offer = { no: offerNoOf(c, v), issuedAt: nowIso(), validUntil: addDays(today(), days), fingerprint: "", template: CURRENT_TEMPLATE };
  v.offer.fingerprint = buildAgreement(c, v).fingerprint;
}
export const offerExpired = (v: ContractVersion) => !!v.offer && !v.holderSig && v.offer.validUntil < today();
/** The Shop Owner still has to issue (or re-issue) the formal offer: never issued, signed before formal offers existed, or expired. */
export const offerNeeded = (v: ContractVersion) => !v.holderSig && (!v.ownerSig || !v.offer || offerExpired(v));

/**
 * The Shop Owner signs by issuing the formal rental offer to the Token Holder; the Token Holder signs by accepting it.
 * Acceptance needs an issued, unexpired offer that InRaf has reviewed, and (from the contract page) the fingerprint of
 * the text the Token Holder read, so nobody can accept terms that changed after they were shown.
 */
export function signContract(s: State, contractId: string, party: "owner" | "holder", name: string, via: "ui" | "simulated" | "seed", opts: { validDays?: number; fingerprint?: string } = {}) {
  const c = contractOf(s, contractId); const v = versionToAct(c);
  const shop = shopOf(s, c.shopId); const holder = holderOf(s, c.holderId);
  if (!name.trim()) fail("Type the signer's full name to sign.");
  if (via === "ui" && party === "owner" && shop.seeded) fail("This is a sample store. Use “Simulate owner signature”.");
  if (via === "ui" && party === "holder" && holder.seeded) fail("This holder is a sample profile. Use “Simulate holder signature”.");
  if (via === "simulated" && party === "owner" && !shop.seeded) fail("You own this store. Sign it yourself.");
  if (via === "simulated" && party === "holder" && !holder.seeded) fail("You are this holder. Sign it yourself.");
  const who = via === "ui" ? ROLE_LABEL[party] : `${ROLE_LABEL[party]} (${via === "seed" ? "seed" : "simulated"})`;

  if (party === "owner") {
    const reissue = !!v.ownerSig && offerNeeded(v);
    if (v.ownerSig && !reissue) fail(`The store owner already issued the offer for v${v.v}.`);
    if (!shop.seeded && v.kind === "original" && roomLeft(s, shop, c.id) <= 0) {
      const next = PLANS[planFor(rentalsHeld(s, shop.id, c.id) + 1)];
      fail(`Your ${PLANS[planOf(shop)].name} plan covers ${PLANS[planOf(shop)].maxRentals} rentals at once. Move to ${next.name} under Money & plan to accept another maker.`);
    }
    ensurePlan(s, shop);
    const days = (OFFER_VALIDITY_CHOICES as readonly number[]).includes(opts.validDays ?? 0) ? opts.validDays! : OFFER_VALID_DAYS;
    v.ownerSig = { name: name.trim(), at: nowIso(), via };
    issueOffer(c, v, days);
    const o = v.offer!;
    audit(s, who, reissue ? "offer.reissued" : "offer.issued", `${c.ref} v${v.v}`, `Formal offer ${o.no} issued to ${holder.name} by “${name.trim()}”, open until ${o.validUntil}, document ${o.fingerprint}`);
    notify(s, "holder", "Formal rental offer received", `${shop.ownerName} sent you offer ${o.no} for ${v.snapshot.shelf.label} at ${shop.name}. Review the agreement and accept it by ${longDate(o.validUntil)}${v.adminApproval ? "" : ", once InRaf's review is complete"}.`, `/contracts/${c.id}`);
    notify(s, "owner", "Offer issued", `Offer ${o.no} was sent to ${holder.name}. It stays open until ${longDate(o.validUntil)}.`, `/contracts/${c.id}`);
    return;
  }

  if (v.holderSig) fail(`The token holder already accepted v${v.v}.`);
  const agreement = buildAgreement(c, v);
  if (via !== "seed") {
    if (!v.ownerSig || !v.offer) fail("The store owner hasn't issued a formal offer for this version yet.");
    if (offerExpired(v)) fail(`Offer ${v.offer.no} expired on ${longDate(v.offer.validUntil)}. Ask the store owner to issue it again.`);
    if (!v.adminApproval) fail("InRaf is still reviewing this agreement. You can accept it once the review is complete.");
    if (v.offer.fingerprint !== agreement.fingerprint || (opts.fingerprint && opts.fingerprint !== agreement.fingerprint)) fail("This offer changed since you opened it. Please review the agreement again before accepting.");
  }
  if (!v.offer) issueOffer(c, v, OFFER_VALID_DAYS); // sample data made before formal offers
  v.holderSig = { name: name.trim(), at: nowIso(), via };
  v.acceptance = { name: name.trim(), at: v.holderSig.at, fingerprint: agreement.fingerprint };
  audit(s, who, "offer.accepted", `${c.ref} v${v.v}`, `Offer ${v.offer!.no} accepted by “${name.trim()}”, document ${agreement.fingerprint}`);
  maybeExecute(s, c, v);
}

function maybeExecute(s: State, c: Contract, v: ContractVersion) {
  if (!v.adminApproval || !v.ownerSig || !v.holderSig) return;
  const prev = executedVersion(c);
  if (prev) prev.status = "superseded";
  v.status = "executed";
  const token = tokenOf(s, c.tokenId);
  token.rent = v.snapshot.terms.monthlyRent;
  // rent schedule
  if (prev && v.kind === "amendment") {
    s.invoices.filter((i) => i.contractId === c.id && !i.paidAt && !i.voidedAt && i.dueDate >= today()).forEach((i) => { i.voidedAt = nowIso(); });
    s.serviceFees.filter((f) => f.contractId === c.id && !f.paidAt && !f.voidedAt && !f.waived && f.dueDate >= today()).forEach((f) => { f.voidedAt = nowIso(); });
  }
  const t = v.snapshot.terms;
  if (t.deposit > 0 && !s.invoices.some((i) => i.contractId === c.id && i.kind === "deposit" && !i.voidedAt)) {
    s.invoices.push({ id: uid("inv"), ref: nextRef(s, "RNT"), contractId: c.id, version: v.v, kind: "deposit", label: "Security deposit", amount: t.deposit, tax: 0, total: t.deposit, dueDate: t.start });
  }
  // Share-of-sales contracts have no fixed rent, so no monthly rent invoices.
  for (let i = 0; i < (t.monthlyRent > 0 ? t.months : 0); i++) {
    const due = addDays(addMonths(t.start, i), 5);
    if (v.kind === "amendment" && due < today()) continue;
    const tax = round2((t.monthlyRent * t.taxRate) / 100);
    s.invoices.push({ id: uid("inv"), ref: nextRef(s, "RNT"), contractId: c.id, version: v.v, kind: "rent", label: `Rent month ${i + 1} (v${v.v})`, amount: t.monthlyRent, tax, total: round2(t.monthlyRent + tax), dueDate: due });
  }
  // InRaf's own monthly service fee, invoiced separately from the rent (src/lib/pricing.ts).
  const fee = t.serviceFee;
  if (fee && !fee.waived && fee.monthly > 0) {
    for (let i = 0; i < t.months; i++) {
      const due = addDays(addMonths(t.start, i), 5);
      if (v.kind === "amendment" && due < today()) continue;
      s.serviceFees.push({ id: uid("fee"), ref: nextRef(s, "FEE"), contractId: c.id, version: v.v, holderId: c.holderId, shopId: c.shopId, label: `InRaf placement fee, month ${i + 1} (v${v.v})`, amount: fee.monthly, dueDate: due });
    }
  }
  audit(s, "System", "contract.executed", `${c.ref} v${v.v}`, `Offer ${v.offer?.no ?? "—"} accepted and reviewed by InRaf; version in force. Confirmations sent to both parties.${fee ? (fee.waived ? " No InRaf placement fee." : ` InRaf placement fee ${fee.monthly.toFixed(2)}/month scheduled.`) : ""}`);
  const shop = shopOf(s, c.shopId); const holder = holderOf(s, c.holderId);
  const what = `${v.snapshot.shelf.label} at ${shop.name}, ${longDate(t.start)} to ${longDate(t.end)}`;
  const deposit = (t.deposit > 0 ? ` Security deposit ${t.deposit.toFixed(2)} is due on ${longDate(t.start)}.` : "")
    + (fee ? (fee.waived ? " There is no InRaf placement fee for this rental." : ` InRaf's placement fee of €${fee.monthly.toFixed(2)} a month is invoiced separately in your portal.`) : "");
  notify(s, "holder", "Rental agreement confirmed", `You accepted offer ${v.offer?.no ?? c.ref}. Agreement ${c.ref} v${v.v} for ${what} is in force.${deposit} The shelf, invoices, deliveries and requests are now in your portal, and the store sees the same records.`, `/contracts/${c.id}`);
  notify(s, "owner", "Rental agreement confirmed", `${holder.name} accepted offer ${v.offer?.no ?? c.ref}. Agreement ${c.ref} v${v.v} for ${what} is in force. The renter, invoices, deliveries and requests are now in your dashboard, and the renter sees the same records.`, `/contracts/${c.id}`);
  notify(s, "admin", "Contract active", `${c.ref} v${v.v} is in force: offer accepted by ${holder.name}.`, `/contracts/${c.id}`);
  ensurePlan(s, shop);
  if (v.acceptance) v.acceptance.confirmedAt = nowIso();
  syncStage(s, token.id);
}

export function newVersion(s: State, contractId: string, kind: Extract<VersionKind, "renewal" | "amendment">, a: { months: number; monthlyRent: number; note: string }, actor: Role) {
  const c = contractOf(s, contractId);
  if (c.terminatedAt) fail("Terminated contracts can't be renewed or amended.");
  if (awaitingVersion(c)) fail("A version is already awaiting signatures. Finish or reject it first.");
  const ex = executedVersion(c) ?? fail("Only an executed contract can be renewed or amended.");
  if (a.months < 1 || a.months > 36) fail("Duration must be 1–36 months.");
  if (a.monthlyRent < 0 || (a.monthlyRent === 0 && ex.snapshot.terms.pricing !== "share")) fail("Rent must be above zero.");
  if (a.monthlyRent > 0 && ex.snapshot.terms.pricing === "share") fail("This contract is share of sales only, so it has no fixed rent.");
  const shop = shopOf(s, c.shopId); const token = tokenOf(s, c.tokenId);
  const start = kind === "renewal" ? ex.snapshot.terms.end : (ex.snapshot.terms.start > today() ? ex.snapshot.terms.start : today());
  const terms = { ...ex.snapshot.terms };
  const snap = snapshot(s, shop, token, holderOf(s, c.holderId), start, a.months, a.monthlyRent, terms);
  // A renewal is a further rental and pays today's fee; an amendment keeps the fee agreed in force. Contracts made
  // before the fee existed stay without one when amended.
  const prevFee = ex.snapshot.terms.serviceFee;
  snap.terms.serviceFee = kind === "renewal" ? renewalFee(s, a.monthlyRent) : prevFee ? amendedFee(prevFee, a.monthlyRent) : undefined;
  const v: ContractVersion = { v: c.versions.length + 1, kind, createdAt: nowIso(), snapshot: snap, status: "awaiting", note: a.note || undefined };
  c.versions.push(v);
  audit(s, ROLE_LABEL[actor], `contract.${kind}`, `${c.ref} v${v.v}`, `New unsigned version (${a.months} mo at ${a.monthlyRent}/mo). ${a.note}`);
  (["owner", "holder", "admin"] as Role[]).forEach((r) => notify(s, r, `Contract ${kind} drafted`, `${c.ref} v${v.v} needs InRaf's review, the store owner's formal offer and the renter's acceptance.`, `/contracts/${c.id}`));
  return c.id;
}

function releaseToken(s: State, c: Contract, why: string) {
  const token = tokenOf(s, c.tokenId);
  token.released = true;
  s.listings.filter((l) => l.tokenId === token.id && l.status === "active").forEach((l) => { l.status = "inactive"; l.statusNote = why; l.updatedAt = nowIso(); });
  s.orders.filter((o) => o.tokenId === token.id && o.payment === "authorized").forEach((o) => {
    o.payment = "cancelled"; o.cancelledAt = nowIso();
    ledger(s, { type: "authorization_cancelled", amount: 0, financial: false, orderId: o.id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: o.listingId, memo: `Authorization released: ${why}` });
  });
}

export function terminateContract(s: State, contractId: string, reason: string, actor: Role) {
  const c = contractOf(s, contractId);
  if (c.terminatedAt) fail("Already terminated.");
  if (!reason.trim()) fail("Give a short termination reason.");
  // A maker who ends a running contract early owes the rent for the notice period, so the store owner isn't left with an
  // empty shelf and no income overnight. The InRaf team can end a contract without it (fraud, prohibited goods).
  const ex = executedVersion(c);
  const notice = ex?.snapshot.terms.noticeDays ?? 0;
  if (actor === "holder" && ex && contractStatus(c) === "active" && notice > 0) {
    const amount = round2((ex.snapshot.terms.monthlyRent * notice) / 30);
    if (amount > 0) {
      s.invoices.push({ id: uid("inv"), ref: nextRef(s, "RNT"), contractId: c.id, version: ex.v, kind: "rent", label: `Notice period (${notice} days)`, amount, tax: 0, total: amount, dueDate: today() });
    }
  }
  c.terminatedAt = nowIso(); c.terminationReason = reason.trim();
  c.versions.filter((v) => v.status === "awaiting").forEach((v) => { v.status = "void"; v.note = "Voided by termination"; });
  s.invoices.filter((i) => i.contractId === c.id && !i.paidAt && !i.voidedAt && i.dueDate > today()).forEach((i) => { i.voidedAt = nowIso(); });
  s.serviceFees.filter((f) => f.contractId === c.id && !f.paidAt && !f.voidedAt && !f.waived && f.dueDate > today()).forEach((f) => { f.voidedAt = nowIso(); });
  releaseToken(s, c, "Contract terminated");
  audit(s, ROLE_LABEL[actor], "contract.terminated", c.ref, `${reason.trim()} — shelf released, sales blocked, future rent voided`);
  (["owner", "holder", "admin"] as Role[]).forEach((r) => notify(s, r, "Contract terminated", `${c.ref}: ${reason.trim()}. The shelf was released.`, `/contracts/${c.id}`));
}

export function payInvoice(s: State, invoiceId: string) {
  const inv = s.invoices.find((i) => i.id === invoiceId) ?? fail("Invoice not found.");
  const st = invoiceStatus(inv);
  if (st === "paid") fail("This rent invoice is already paid.");
  if (st === "void") fail("This invoice was voided.");
  const c = contractOf(s, inv.contractId);
  const fee = lateFeeFor(s, inv);
  inv.lateFee = fee; inv.paidAt = nowIso(); inv.receiptRef = nextRef(s, "RCPT");
  ledger(s, { type: inv.kind === "deposit" ? "deposit_paid" : "rent_paid", amount: inv.total + fee, invoiceId: inv.id, contractId: c.id, shopId: c.shopId, tokenId: c.tokenId, holderId: c.holderId, memo: `${inv.label}${fee ? ` incl. late fee ${fee}` : ""} — simulated payment, no money moved` });
  audit(s, ROLE_LABEL.holder, "rent.paid", inv.ref, `Simulated rent payment ${inv.receiptRef}`);
  notify(s, "owner", "Rent payment recorded", `${inv.ref} (${inv.label}) marked paid — simulated.`, "/owner-dashboard?tab=rent");
  notify(s, "holder", "Rent receipt ready", `Demo receipt ${inv.receiptRef} for ${inv.label}.`, `/contracts/${c.id}`);
}

// ---------- InRaf's service fee (Phase 0 revenue model) ----------
/** The InRaf team changes the fee settings. Offers already made keep the fee they were made with. */
export function setPricing(s: State, a: { feePct: number; minMonthly: number; firstContractFree: boolean; planPrices?: Partial<Record<PlanId, number>> }, by: string) {
  const pct = Number(a.feePct), min = Number(a.minMonthly);
  if (!(pct >= FEE_PCT_RANGE[0] && pct <= FEE_PCT_RANGE[1])) fail(`The fee must be between ${FEE_PCT_RANGE[0]}% and ${FEE_PCT_RANGE[1]}% of the rent.`);
  if (!(min >= MIN_FEE_RANGE[0] && min <= MIN_FEE_RANGE[1])) fail(`The minimum must be between ${MIN_FEE_RANGE[0]} and ${MIN_FEE_RANGE[1]} EUR a month.`);
  const prev = s.pricing?.edition === PRICING_EDITION ? s.pricing : undefined;
  const planPrices = Object.fromEntries(PLAN_IDS.map((id) => {
    const v = Number(a.planPrices?.[id] ?? planPrice(prev ?? {}, id));
    if (!(v >= PLAN_PRICE_RANGE[0] && v <= PLAN_PRICE_RANGE[1])) fail(`A plan must cost between ${PLAN_PRICE_RANGE[0]} and ${PLAN_PRICE_RANGE[1]} EUR a month.`);
    return [id, round2(v)];
  })) as Record<PlanId, number>;
  s.pricing = { feePct: round2(pct), minMonthly: round2(min), firstContractFree: !!a.firstContractFree, planPrices, edition: PRICING_EDITION, updatedAt: nowIso(), updatedBy: by };
  audit(s, ROLE_LABEL.admin, "pricing.updated", "PRICING", `Shop plans ${PLAN_IDS.map((id) => `${id} ${planPrices[id].toFixed(2)}`).join(", ")}; placement fee ${s.pricing.feePct}% of rent, minimum ${s.pricing.minMonthly.toFixed(2)}/month, first rental ${s.pricing.firstContractFree ? "free" : "charged"}${prev ? ` (was ${prev.feePct}%, minimum ${prev.minMonthly.toFixed(2)}, first rental ${prev.firstContractFree ? "free" : "charged"})` : ""}. Applies to new requests only.`);
}

/** The InRaf team switches a module on or off. Nothing the module recorded is deleted when it is switched off. */
export function setFeature(s: State, key: string, on: boolean, by: string) {
  const f = FEATURES.find((x) => x.key === key) ?? fail("Unknown feature.");
  const was = featureOn(s, f.key);
  if (was === on) return;
  s.features = { ...s.features, [f.key]: { on, updatedAt: nowIso(), updatedBy: by } };
  audit(s, ROLE_LABEL.admin, on ? "feature.on" : "feature.off", "FEATURES", `${f.label} switched ${on ? "on" : "off"}.`);
}

const feeOf = (s: State, id: string) => s.serviceFees.find((f) => f.id === id) ?? fail("Service fee not found.");
export const feeStatus = (f: { paidAt?: string; voidedAt?: string; waived?: unknown; dueDate: string }): "paid" | "waived" | "void" | "overdue" | "due" =>
  f.voidedAt ? "void" : f.waived ? "waived" : f.paidAt ? "paid" : f.dueDate < today() ? "overdue" : "due";
function feeOpen(f: Parameters<typeof feeStatus>[0]) {
  const st = feeStatus(f);
  if (st === "paid") fail("This fee is already confirmed as paid.");
  if (st === "waived") fail("This fee was waived.");
  if (st === "void") fail("This fee was cancelled.");
}

/** The maker tells InRaf it has paid a service fee. The InRaf team then confirms receipt. */
export function reportServiceFeePaid(s: State, feeId: string, a: { paidOn: string; method: string; reference?: string }) {
  const f = feeOf(s, feeId); feeOpen(f);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.paidOn ?? "") || a.paidOn > today()) fail("Enter the date you paid (not in the future).");
  f.reported = { at: nowIso(), paidOn: a.paidOn, method: methodOk(a.method), reference: refOk(a.reference) };
  audit(s, ROLE_LABEL.holder, "service_fee.reported", f.ref, `${f.label}: paid ${a.paidOn} by ${f.reported.method}${f.reported.reference ? ` (${f.reported.reference})` : ""}`);
  notify(s, "admin", "Service fee payment reported", `${holderOf(s, f.holderId).name} says ${f.ref} (${f.amount.toFixed(2)}) was paid on ${longDate(a.paidOn)} by ${f.reported.method}. Confirm once it has arrived.`, "/admin?tab=pricing");
}

/** The InRaf team confirms it received a service fee. */
export function confirmServiceFeePaid(s: State, feeId: string, a: { method?: string; reference?: string } = {}) {
  const f = feeOf(s, feeId); feeOpen(f);
  f.paidAt = nowIso(); f.method = methodOk(a.method ?? f.reported?.method); f.reference = refOk(a.reference ?? f.reported?.reference); f.receiptRef = nextRef(s, "RCPT");
  ledger(s, { type: "service_fee_paid", amount: f.amount, contractId: f.contractId, shopId: f.shopId, holderId: f.holderId, memo: `${f.ref} ${f.label} — paid to InRaf by ${f.method}${f.reference ? ` (${f.reference})` : ""}` });
  audit(s, ROLE_LABEL.admin, "service_fee.confirmed", f.ref, `Receipt ${f.receiptRef}: ${f.method}${f.reference ? ` ${f.reference}` : ""}`);
  notify(s, "holder", "Service fee received", `InRaf received ${f.ref} (${f.label}, ${f.amount.toFixed(2)}). Receipt ${f.receiptRef}.`, `/contracts/${f.contractId}`);
}

/** The InRaf team waives one month's fee (a goodwill gesture or a correction), with the reason on record. */
export function waiveServiceFee(s: State, feeId: string, reason: string) {
  const f = feeOf(s, feeId); feeOpen(f);
  const why = String(reason ?? "").trim().slice(0, 300);
  if (why.length < 3) fail("Give a short reason for waiving the fee.");
  f.waived = { at: nowIso(), reason: why };
  audit(s, ROLE_LABEL.admin, "service_fee.waived", f.ref, why);
  notify(s, "holder", "Service fee waived", `InRaf waived ${f.ref} (${f.label}): ${why}`, `/contracts/${f.contractId}`);
}

// ---------- payments made outside InRaf (live site) ----------
const methodOk = (m: unknown) => { const v = String(m ?? "").trim(); if (!v || v.length > 60) fail("Choose how the payment was made."); return v; };
const refOk = (r: unknown) => String(r ?? "").trim().slice(0, 120);

/** The renter tells the store owner it has paid an invoice directly. The owner then confirms receipt. */
export function reportInvoicePaid(s: State, invoiceId: string, a: { paidOn: string; method: string; reference?: string }) {
  const inv = s.invoices.find((i) => i.id === invoiceId) ?? fail("Invoice not found.");
  const st = invoiceStatus(inv);
  if (st === "paid") fail("This invoice is already confirmed as paid.");
  if (st === "void") fail("This invoice was cancelled.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.paidOn ?? "") || a.paidOn > today()) fail("Enter the date you paid (not in the future).");
  const c = contractOf(s, inv.contractId);
  inv.reported = { at: nowIso(), paidOn: a.paidOn, method: methodOk(a.method), reference: refOk(a.reference) };
  audit(s, ROLE_LABEL.holder, "payment.reported", inv.ref, `${inv.label}: paid ${a.paidOn} by ${inv.reported.method}${inv.reported.reference ? ` (${inv.reported.reference})` : ""}`);
  notify(s, "owner", "Payment reported", `${holderOf(s, c.holderId).name} says ${inv.ref} (${inv.label}, ${inv.total.toFixed(2)}) was paid on ${longDate(a.paidOn)} by ${inv.reported.method}. Confirm once you've received it.`, `/contracts/${c.id}`);
}

/** The store owner confirms it received an invoice's payment. No late fee if the renter paid within the grace period. */
export function confirmInvoicePaid(s: State, invoiceId: string, a: { method?: string; reference?: string; waiveLateFee?: boolean } = {}) {
  const inv = s.invoices.find((i) => i.id === invoiceId) ?? fail("Invoice not found.");
  const st = invoiceStatus(inv);
  if (st === "paid") fail("This invoice is already confirmed as paid.");
  if (st === "void") fail("This invoice was cancelled.");
  const c = contractOf(s, inv.contractId);
  const v = c.versions.find((x) => x.v === inv.version);
  const paidOn = inv.reported?.paidOn ?? today();
  const lateBy = Math.round((Date.parse(paidOn) - Date.parse(inv.dueDate)) / 86_400_000);
  const fee = a.waiveLateFee || !v || lateBy <= v.snapshot.terms.graceDays ? 0 : round2((inv.total * v.snapshot.terms.lateFeePct) / 100);
  const method = methodOk(a.method ?? inv.reported?.method);
  inv.lateFee = fee; inv.lateFeeWaived = !!a.waiveLateFee && lateBy > (v?.snapshot.terms.graceDays ?? 0);
  inv.paidAt = nowIso(); inv.receiptRef = nextRef(s, "RCPT"); inv.method = method; inv.paymentRef = refOk(a.reference ?? inv.reported?.reference);
  ledger(s, { type: inv.kind === "deposit" ? "deposit_paid" : "rent_paid", amount: inv.total + fee, invoiceId: inv.id, contractId: c.id, shopId: c.shopId, tokenId: c.tokenId, holderId: c.holderId, memo: `${inv.label}${fee ? ` incl. late fee ${fee}` : ""} — paid directly to the store owner by ${method}${inv.paymentRef ? ` (${inv.paymentRef})` : ""}, confirmed on InRaf` });
  audit(s, ROLE_LABEL.owner, "payment.confirmed", inv.ref, `Receipt ${inv.receiptRef}: ${method}${inv.paymentRef ? ` ${inv.paymentRef}` : ""}${fee ? `, late fee ${fee}` : ""}${inv.lateFeeWaived ? ", late fee waived" : ""}`);
  notify(s, "holder", "Payment confirmed", `${shopOf(s, c.shopId).name} confirmed it received ${inv.ref} (${inv.label}). Receipt ${inv.receiptRef}.${fee ? ` A late fee of ${fee.toFixed(2)} was included.` : ""}`, `/contracts/${c.id}`);
  notify(s, "owner", "Payment recorded", `${inv.ref} (${inv.label}) is recorded as received. Receipt ${inv.receiptRef}.`, `/contracts/${c.id}`);
}

/** After the agreement ends, the store owner returns the deposit, itemising any deduction (agreement clause 5). */
export function returnDeposit(s: State, invoiceId: string, a: { amount: number; deductions?: string; method: string; reference?: string }) {
  const inv = s.invoices.find((i) => i.id === invoiceId) ?? fail("Invoice not found.");
  if (inv.kind !== "deposit") fail("Only a security deposit can be returned.");
  if (!inv.paidAt) fail("This deposit was never confirmed as paid.");
  if (inv.returned) fail("This deposit has already been returned.");
  const c = contractOf(s, inv.contractId);
  const end = executedVersion(c)?.snapshot.terms.end ?? "9999-12-31";
  if (!c.terminatedAt && end > today()) fail("The deposit is returned after the agreement ends.");
  const amount = round2(Number(a.amount));
  if (!(amount >= 0) || amount > inv.total) fail(`Return between 0 and ${inv.total.toFixed(2)}.`);
  const deductions = String(a.deductions ?? "").trim().slice(0, 1000);
  if (amount < inv.total && deductions.length < 10) fail("Itemise and explain each deduction (the renter can see and dispute it).");
  inv.returned = { at: nowIso(), amount, deductions, method: methodOk(a.method), reference: refOk(a.reference) };
  ledger(s, { type: "deposit_returned", amount: -amount, invoiceId: inv.id, contractId: c.id, shopId: c.shopId, tokenId: c.tokenId, holderId: c.holderId, memo: `Deposit returned by ${inv.returned.method}${amount < inv.total ? `; deducted ${round2(inv.total - amount)}: ${deductions}` : " in full"}` });
  audit(s, ROLE_LABEL.owner, "deposit.returned", inv.ref, `${amount} of ${inv.total}${deductions ? ` — ${deductions}` : ""}`);
  notify(s, "holder", "Deposit returned", `${shopOf(s, c.shopId).name} returned ${amount.toFixed(2)} of your ${inv.total.toFixed(2)} deposit by ${inv.returned.method}.${amount < inv.total ? ` Deductions: ${deductions}. If you disagree, open an incident within 14 days.` : ""}`, `/contracts/${c.id}`);
}

/** A shopper paid at the store's till: the store records the sale so stock and the maker's earnings stay in step. */
export function recordTillSale(s: State, listingId: string, qty: number) {
  const l = listingOf(s, listingId);
  if (!Number.isInteger(qty) || qty < 1 || qty > 500) fail("Enter how many units were sold (a whole number).");
  const reason = listingBlockReason(s, l); if (reason) fail(reason);
  if (qty > l.available) fail(`Only ${l.available} on the shelf according to InRaf. Count the shelf, or ask the maker to update the stock.`);
  const c = contractOfToken(s, l.tokenId) ?? fail("No agreement for this shelf.");
  const subtotal = round2(l.retail * qty);
  const tax = round2((subtotal * l.taxRate) / 100);
  const ct = executedVersion(c)?.snapshot.terms;
  const sharePct = ct && ct.pricing && ct.pricing !== "fixed" ? ct.salesSharePct ?? 0 : 0;
  const shopShare = round2((subtotal * sharePct) / 100);
  const id = uid("ord"); const at = nowIso();
  const o: Order = {
    id, ref: nextRef(s, "ORD"), listingId: l.id, tokenId: l.tokenId, shopId: l.shopId, holderId: l.holderId, contractId: c.id,
    productName: l.name, sku: l.sku, qty, unit: l.retail, subtotal, tax, taxRate: l.taxRate, serviceFee: 0, commission: 0, gross: round2(subtotal + tax),
    net: round2(subtotal - shopShare), shopShare, sharePct, payment: "captured", payout: "pending", simRef: `TILL-${String(s.seq).padStart(5, "0")}`,
    customerLabel: "Paid at the store", createdAt: at, authorizedAt: at, capturedAt: at, stockDeducted: true, channel: "till",
  };
  s.orders.push(o);
  l.available -= qty; l.sold += qty; l.updatedAt = at;
  const t = tokenOf(s, l.tokenId);
  ledger(s, { type: "till_sale", amount: o.gross, orderId: id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: l.id, memo: `${qty} × ${l.name} paid at the store's till; the store collected ${o.gross.toFixed(2)} incl. tax` });
  if (tax) ledger(s, { type: "tax_collected", amount: tax, orderId: id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: l.id, memo: `Tax ${l.taxRate}% collected by the store at the till` });
  if (shopShare) ledger(s, { type: "shop_share", amount: shopShare, orderId: id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: l.id, memo: `Store's ${sharePct}% share, kept by the store` });
  ledger(s, { type: "holder_payable", amount: o.net, orderId: id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: l.id, memo: "Due from the store to the maker at the monthly settlement" });
  audit(s, ROLE_LABEL.owner, "sale.recorded", o.ref, `${qty} × ${l.sku} at the till; stock −${qty}`);
  notify(s, "holder", "Sale at the store", `${qty} × ${l.name} sold at ${shopOf(s, l.shopId).name} (${o.ref}). ${o.net.toFixed(2)} is due to you from the store.`, "/dashboard?tab=sales");
  if (l.available === 0) notify(s, "holder", "Sold out", `${l.name} is sold out on ${shelfLabel(shopOf(s, l.shopId), t.slot)}.`, `/shelf/${t.id}`);
  else if (l.available <= 3) notify(s, "holder", "Low stock", `${l.name}: only ${l.available} left.`, `/shelf/${t.id}`);
  return id;
}

/** The store refunded a till sale. */
export function recordTillRefund(s: State, orderId: string, restock: boolean, note: string) {
  const o = orderOf(s, orderId);
  if (o.channel !== "till") fail("Only sales recorded at the till can be refunded by the store.");
  if (o.payment !== "captured") fail("This sale was already refunded.");
  if (!note.trim()) fail("Give the reason for the refund.");
  o.refund = { status: "requested", reason: note.trim(), requestedAt: nowIso() };
  decideRefund(s, o.id, true, restock, note.trim(), "owner");
}

/** The store pays the maker for its till sales and records it. */
export function settleWithMaker(s: State, tokenId: string, a: { method: string; reference?: string; by: string }) {
  const t = tokenOf(s, tokenId);
  const due = s.orders.filter((o) => o.tokenId === t.id && o.channel === "till" && o.payment === "captured" && o.payout === "pending");
  if (!due.length) fail("Nothing is due to the maker for this shelf.");
  const method = methodOk(a.method); const reference = refOk(a.reference);
  const total = round2(due.reduce((x, o) => x + o.net, 0));
  for (const o of due) {
    o.payout = "settled"; o.settledAt = nowIso(); o.settlement = { method, reference, by: a.by };
    ledger(s, { type: "payout_settled", amount: o.net, orderId: o.id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: o.listingId, memo: `Paid by the store to the maker by ${method}${reference ? ` (${reference})` : ""}` });
  }
  const shop = shopOf(s, t.shopId);
  audit(s, ROLE_LABEL.owner, "settlement.paid", shelfLabel(shop, t.slot), `${total} to ${holderOf(s, t.holderId).name} for ${due.length} sale(s) by ${method}${reference ? ` ${reference}` : ""}`);
  notify(s, "holder", "Payment from the store", `${shop.name} paid you ${total.toFixed(2)} for ${due.length} sale(s) by ${method}${reference ? ` (ref. ${reference})` : ""}. If it hasn't arrived, open an incident on the shelf.`, "/dashboard?tab=money");
  notify(s, "owner", "Settlement recorded", `You recorded paying ${holderOf(s, t.holderId).name} ${total.toFixed(2)} for ${due.length} sale(s).`, "/owner-dashboard?tab=money");
  return total;
}

export function setShelfSuspended(s: State, tokenId: string, on: boolean, note: string, actor: Role = "admin") {
  const t = tokenOf(s, tokenId);
  if (!!t.suspended === on) fail(on ? "Shelf already suspended." : "Shelf is not suspended.");
  t.suspended = on;
  const shop = shopOf(s, t.shopId);
  audit(s, ROLE_LABEL[actor], on ? "shelf.suspended" : "shelf.reinstated", shelfLabel(shop, t.slot), note || "—");
  notify(s, "holder", on ? "Shelf suspended" : "Shelf reinstated", `${shelfLabel(shop, t.slot)} at ${shop.name}${note ? `: ${note}` : ""}`, `/shelf/${t.id}`);
  notify(s, "owner", on ? "Shelf suspended" : "Shelf reinstated", `${shelfLabel(shop, t.slot)} at ${shop.name}`, "/owner-dashboard?tab=shelves");
}

// ---------- products ----------
export function syncStage(s: State, tokenId: string) {
  const t = tokenOf(s, tokenId);
  const L = s.listings.filter((l) => l.tokenId === tokenId && l.status !== "removed");
  t.stage = L.some((l) => l.status === "active") ? "B" : L.some((l) => l.status === "approved" || l.status === "inactive") ? "approved" : L.some((l) => l.status === "pending") ? "requested" : L.some((l) => l.status === "rejected") ? "rejected" : "A";
}

export type ListingInput = Pick<Listing, "name" | "sku" | "category" | "description" | "color" | "imageUrl" | "origin" | "retail" | "cost" | "taxRate" | "batch" | "expiry" | "initialQty"> & Partial<Pick<Listing, "offer" | "wasPrice" | "story">>;

/** Rules for the two special offers; see OFFERS in data.ts. */
function validateOffer(a: ListingInput, shop: Shop) {
  if (a.offer === "expiring") {
    if (!a.expiry) fail("About to Expire: set the batch expiry date.");
    if (a.expiry && a.expiry > addDays(today(), EXPIRING_WINDOW_DAYS)) fail(`About to Expire: the batch must expire within ${EXPIRING_WINDOW_DAYS} days.`);
    if (!(a.wasPrice && a.wasPrice > a.retail)) fail("About to Expire: the usual price must be higher than the offer price.");
  } else if (a.offer === "flying") {
    if (shop.venue !== "airport") fail("About to Fly Inside: this product is sold in airport shops only.");
    if (a.origin !== shop.country) fail("About to Fly Inside: products must be made in the airport's own country.");
    if (!a.story?.trim()) fail("About to Fly Inside: add the story of where the product comes from.");
    if (a.story && a.story.length > 400) fail("About to Fly Inside: keep the story under 400 characters.");
  }
}

function validateListing(a: ListingInput) {
  if (!a.name.trim()) fail("Product name is required.");
  if (!a.sku.trim()) fail("SKU is required.");
  if (!(a.retail > 0)) fail("Retail price must be above zero.");
  if (a.cost < 0) fail("Cost can't be negative.");
  if (a.taxRate < 0 || a.taxRate > 40) fail("Tax rate must be 0–40% (illustrative).");
  if (!Number.isInteger(a.initialQty) || a.initialQty < 1) fail("Quantity must be a whole number of at least 1.");
  if (a.imageUrl && !/^https:\/\/\S+$/.test(a.imageUrl)) fail("Image URL must start with https://");
  if (a.imageUrl && a.imageUrl.length > 300) fail("Image URL is too long (300 characters max).");
  if (a.expiry && a.expiry < today()) fail("This batch is already expired.");
}

export function createListing(s: State, tokenId: string, a: ListingInput, actor: Role = "holder"): string {
  const t = tokenOf(s, tokenId);
  if (t.released) fail("This shelf was released.");
  validateListing(a);
  const shop = shopOf(s, t.shopId);
  validateOffer(a, shop);
  if (s.listings.some((l) => l.tokenId === tokenId && l.sku.trim().toLowerCase() === a.sku.trim().toLowerCase() && l.status !== "removed")) fail("That SKU already exists on this shelf.");
  const used = shelfUnits(s, tokenId);
  if (used + a.initialQty > shop.shelf.capacity) fail(`Shelf capacity is ${shop.shelf.capacity} units; ${used} already allocated. Max you can add: ${Math.max(0, shop.shelf.capacity - used)}.`);
  const id = uid("lst");
  s.listings.push({ ...a, name: a.name.trim(), sku: a.sku.trim().toUpperCase(), id, tokenId, shopId: shop.id, holderId: t.holderId, available: a.initialQty, sold: 0, returned: 0, status: "pending", createdAt: nowIso(), updatedAt: nowIso() });
  syncStage(s, tokenId);
  audit(s, ROLE_LABEL[actor], "product.submitted", a.sku.toUpperCase(), `${a.initialQty} × ${a.name} for ${shelfLabel(shop, t.slot)}`);
  notify(s, "owner", "Product awaiting approval", `${a.name} (${a.initialQty} units) for ${shop.name}.`, "/owner-dashboard");
  return id;
}

export function updateListing(s: State, id: string, a: ListingInput) {
  const l = listingOf(s, id);
  if (l.status === "removed") fail("Removed products can't be edited.");
  if (reservedQty(s, id) > 0) fail("A checkout is in progress for this product. Try again after it completes.");
  validateListing(a);
  const shop = shopOf(s, l.shopId);
  validateOffer(a, shop);
  const newAvail = l.status === "pending" || l.status === "rejected" || l.status === "draft" ? a.initialQty : l.available;
  if (shelfUnits(s, l.tokenId, l.id) + newAvail > shop.shelf.capacity) fail(`That exceeds shelf capacity (${shop.shelf.capacity} units).`);
  const commercial = a.name !== l.name || a.retail !== l.retail || a.category !== l.category || a.taxRate !== l.taxRate || a.expiry !== l.expiry || a.batch !== l.batch || a.offer !== l.offer || a.wasPrice !== l.wasPrice || a.story !== l.story;
  const initial = l.sold === 0 ? a.initialQty : l.initialQty;
  Object.assign(l, { ...a, sku: a.sku.trim().toUpperCase(), initialQty: initial, available: newAvail, updatedAt: nowIso() });
  if (commercial && (l.status === "approved" || l.status === "active" || l.status === "inactive" || l.status === "rejected")) {
    l.status = "pending"; l.statusNote = "Edited — needs owner re-approval";
    notify(s, "owner", "Edited product needs approval", `${l.name} was changed.`, "/owner-dashboard");
  }
  syncStage(s, l.tokenId);
  audit(s, ROLE_LABEL.holder, "product.updated", l.sku, commercial ? "Commercial fields changed; re-approval required" : "Description/image updated");
}

export function decideListing(s: State, id: string, ok: boolean, note: string, actor = ROLE_LABEL.owner) {
  const l = listingOf(s, id);
  if (l.status !== "pending") fail("This product isn't waiting for a decision.");
  l.status = ok ? "approved" : "rejected"; l.statusNote = note || undefined; l.updatedAt = nowIso();
  syncStage(s, l.tokenId);
  audit(s, actor, ok ? "product.approved" : "product.rejected", l.sku, note || "—");
  notify(s, "holder", ok ? "Product approved" : "Product rejected", `${l.name}${note ? `: ${note}` : ""}${ok ? ". Activate it when your contract is active." : ""}`, `/shelf/${l.tokenId}`);
}

export function activateListing(s: State, id: string) {
  const l = listingOf(s, id);
  if (l.status !== "approved" && l.status !== "inactive") fail("Only owner-approved products can be put on sale.");
  const t = tokenOf(s, l.tokenId);
  const r = shelfBlockReason(s, t); if (r) fail(r);
  if (isExpired(l)) fail("This batch has expired.");
  if (l.available <= 0) fail("No stock left. Restock first.");
  l.status = "active"; l.statusNote = undefined; l.updatedAt = nowIso();
  t.stockCost = round2((t.stockCost ?? 0) + (l.sold === 0 ? l.cost * l.initialQty : 0));
  syncStage(s, t.id);
  audit(s, ROLE_LABEL.holder, "product.activated", l.sku, `${l.available} units on sale`);
  notify(s, "holder", "Product live", `${l.name} is on sale via the shelf QR.`, `/shelf/${t.id}`);
}

export function deactivateListing(s: State, id: string) {
  const l = listingOf(s, id);
  if (l.status !== "active") fail("Product isn't on sale.");
  if (reservedQty(s, id) > 0) fail("A checkout is in progress. Try again shortly.");
  l.status = "inactive"; l.updatedAt = nowIso();
  syncStage(s, l.tokenId);
  audit(s, ROLE_LABEL.holder, "product.deactivated", l.sku, "Taken off sale");
}

export function removeListing(s: State, id: string) {
  const l = listingOf(s, id);
  if (l.status === "removed") fail("Already removed.");
  if (reservedQty(s, id) > 0) fail("A checkout is in progress. Try again shortly.");
  l.status = "removed"; l.updatedAt = nowIso();
  syncStage(s, l.tokenId);
  audit(s, ROLE_LABEL.holder, "product.removed", l.sku, `${l.available} units withdrawn from shelf`);
}

export function restockListing(s: State, id: string, qty: number) {
  const l = listingOf(s, id);
  if (!Number.isInteger(qty) || qty < 1) fail("Restock quantity must be a whole number of at least 1.");
  if (l.status === "removed" || l.status === "rejected" || l.status === "pending") fail("Only approved products can be restocked.");
  if (isExpired(l)) fail("This batch is expired. Create a new batch instead.");
  const shop = shopOf(s, l.shopId);
  const used = shelfUnits(s, l.tokenId);
  if (used + qty > shop.shelf.capacity) fail(`Capacity ${shop.shelf.capacity} units; only ${Math.max(0, shop.shelf.capacity - used)} free.`);
  l.available += qty; l.initialQty += qty; l.updatedAt = nowIso();
  movement(s, l, "restock", qty, { by: "holder", byName: holderOf(s, l.holderId).name, source: "maker-reported", note: "Added by the maker" });
  audit(s, ROLE_LABEL.holder, "product.restocked", l.sku, `+${qty} units`);
}

// ---------- orders & payments ----------
export function authorize(s: State, listingId: string, qty: number, decline: boolean): string {
  const l = listingOf(s, listingId);
  if (!Number.isInteger(qty) || qty < 1) fail("Choose a whole quantity of at least 1.");
  if (qty > 20) fail("Max 20 units per order in this demo.");
  const reason = listingBlockReason(s, l); if (reason) fail(reason);
  const free = l.available - reservedQty(s, l.id);
  if (qty > free) fail(`Only ${free} left right now.`);
  const c = contractOfToken(s, l.tokenId) ?? fail("No contract.");
  const subtotal = round2(l.retail * qty);
  const tax = round2((subtotal * l.taxRate) / 100);
  const commission = round2((subtotal * PLATFORM_COMMISSION_PCT) / 100);
  const fee = CUSTOMER_SERVICE_FEE;
  const gross = round2(subtotal + tax + fee);
  const ct = executedVersion(c)?.snapshot.terms;
  const sharePct = ct && ct.pricing && ct.pricing !== "fixed" ? ct.salesSharePct ?? 0 : 0;
  const shopShare = round2((subtotal * sharePct) / 100);
  const id = uid("ord");
  const o: Order = {
    id, ref: nextRef(s, "ORD"), listingId: l.id, tokenId: l.tokenId, shopId: l.shopId, holderId: l.holderId, contractId: c.id,
    productName: l.name, sku: l.sku, qty, unit: l.retail, subtotal, tax, taxRate: l.taxRate, serviceFee: fee, commission, gross, net: round2(subtotal - commission - shopShare), shopShare, sharePct,
    payment: decline ? "failed" : "authorized", payout: "none", simRef: `SIMULATED-${String(s.seq).padStart(5, "0")}`, customerLabel: `Customer #${String(s.seq).padStart(4, "0")}`,
    createdAt: nowIso(), stockDeducted: false,
  };
  if (decline) {
    o.failedAt = nowIso();
    s.orders.push(o);
    ledger(s, { type: "authorization_failed", amount: 0, financial: false, orderId: id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: l.id, memo: `Simulated decline for ${gross}` });
    notify(s, "customer", "Payment declined (simulated)", `${o.ref}: nothing was charged. You can try again.`, `/orders/${id}`);
    notify(s, "holder", "Customer payment failed", `${o.ref} for ${l.name} was declined (simulated).`, "/dashboard?tab=orders");
    audit(s, ROLE_LABEL.customer, "payment.failed", o.ref, "Simulated authorization decline");
    return id;
  }
  o.authorizedAt = nowIso();
  s.orders.push(o);
  ledger(s, { type: "authorization", amount: gross, financial: false, orderId: id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: l.id, memo: `Hold of ${qty} unit(s) reserved; no stock deducted yet` });
  audit(s, ROLE_LABEL.customer, "payment.authorized", o.ref, `${qty} × ${l.name} reserved`);
  return id;
}

export function capture(s: State, orderId: string) {
  const o = orderOf(s, orderId);
  if (o.payment === "captured") fail("This payment was already captured.");
  if (o.payment !== "authorized") fail(`Can't capture a ${o.payment} payment.`);
  const l = listingOf(s, o.listingId);
  const t = tokenOf(s, o.tokenId);
  const block = shelfBlockReason(s, t);
  if (block || l.status !== "active" || isExpired(l)) {
    o.payment = "cancelled"; o.cancelledAt = nowIso();
    ledger(s, { type: "authorization_cancelled", amount: 0, financial: false, orderId: o.id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: l.id, memo: "Auto-released: shelf or product no longer sellable" });
    throw new DemoError(`${block ?? "Product is no longer on sale."} The hold was released; nothing was charged.`);
  }
  if (o.stockDeducted) fail("Stock already deducted for this order.");
  if (l.available < o.qty) fail("Not enough stock to complete this order (oversell blocked).");
  l.available -= o.qty; l.sold += o.qty; l.updatedAt = nowIso();
  o.stockDeducted = true; o.payment = "captured"; o.capturedAt = nowIso(); o.payout = "pending";
  const base = { orderId: o.id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: l.id };
  ledger(s, { ...base, type: "capture_gross", amount: o.gross, memo: "Simulated capture (customer paid)" });
  ledger(s, { ...base, type: "tax_collected", amount: o.tax, memo: `Illustrative tax ${o.taxRate}%` });
  ledger(s, { ...base, type: "platform_fee", amount: round2(o.commission + o.serviceFee), memo: `Commission ${PLATFORM_COMMISSION_PCT}% + service fee` });
  if (o.shopShare) ledger(s, { ...base, type: "shop_share", amount: o.shopShare, memo: `Store owner's ${o.sharePct}% share of sales — settles with the payout` });
  ledger(s, { ...base, type: "holder_payable", amount: o.net, memo: "Net due to token holder — payout pending, not settled" });
  audit(s, ROLE_LABEL.customer, "payment.captured", o.ref, `Stock −${o.qty} (${l.sku}); payout pending`);
  notify(s, "customer", "Receipt ready", `${o.ref}: ${o.qty} × ${o.productName}. Simulated payment captured.`, `/orders/${o.id}`);
  notify(s, "holder", "New sale", `${o.qty} × ${o.productName} sold (${o.ref}). Payout pending — not settled.`, "/dashboard?tab=orders");
  notify(s, "admin", "Payment captured", `${o.ref} captured; payout pending.`, "/admin?tab=finance");
  if (l.available === 0) {
    notify(s, "holder", "Sold out", `${l.name} is sold out on ${shelfLabel(shopOf(s, l.shopId), t.slot)}.`, `/shelf/${t.id}`);
    notify(s, "owner", "Shelf product sold out", `${l.name} sold out.`, "/owner-dashboard?tab=shelves");
  } else if (l.available <= 3) {
    notify(s, "holder", "Low stock", `${l.name}: only ${l.available} left.`, `/shelf/${t.id}`);
  }
}

export function cancelAuthorization(s: State, orderId: string) {
  const o = orderOf(s, orderId);
  if (o.payment !== "authorized") fail(`Can't cancel a ${o.payment} payment.`);
  o.payment = "cancelled"; o.cancelledAt = nowIso();
  ledger(s, { type: "authorization_cancelled", amount: 0, financial: false, orderId: o.id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: o.listingId, memo: "Customer cancelled; hold released, nothing charged" });
  audit(s, ROLE_LABEL.customer, "payment.cancelled", o.ref, "Authorization voided");
}

export function requestRefund(s: State, orderId: string, reason: string) {
  const o = orderOf(s, orderId);
  if (o.payment !== "captured") fail("Only captured payments can be refunded.");
  if (o.refund && o.refund.status !== "rejected") fail("A refund was already requested for this order.");
  if (o.refund?.status === "rejected") fail("The refund request for this order was declined. Contact support.");
  if (!reason.trim()) fail("Tell us briefly why.");
  o.refund = { status: "requested", reason: reason.trim(), requestedAt: nowIso() };
  audit(s, ROLE_LABEL.customer, "refund.requested", o.ref, reason.trim());
  notify(s, "admin", "Refund requested", `${o.ref}: ${reason.trim()}`, "/admin?tab=finance");
  notify(s, "holder", "Refund requested", `${o.ref} (${o.productName}).`, "/dashboard?tab=orders");
}

export function decideRefund(s: State, orderId: string, approve: boolean, restock: boolean, note: string, actor: Role = "admin") {
  const o = orderOf(s, orderId);
  if (!o.refund || o.refund.status !== "requested") fail("No open refund request on this order.");
  if (o.payment === "refunded") fail("Already refunded.");
  if (!approve) {
    o.refund.status = "rejected"; o.refund.decidedAt = nowIso(); o.refund.note = note || undefined;
    audit(s, ROLE_LABEL.admin, "refund.rejected", o.ref, note || "—");
    notify(s, "customer", "Refund declined", `${o.ref}${note ? `: ${note}` : ""}`, `/orders/${o.id}`);
    return;
  }
  if (o.payout === "processing") fail("Payout is processing with the (simulated) provider. Confirm or fail it first, then refund.");
  const base = { orderId: o.id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: o.listingId };
  ledger(s, { ...base, type: "refund_gross", amount: -o.gross, memo: "Full refund to customer (simulated)" });
  ledger(s, { ...base, type: "tax_reversed", amount: -o.tax, memo: "Tax reversed" });
  ledger(s, { ...base, type: "platform_fee_reversed", amount: -round2(o.commission + o.serviceFee), memo: "Fees reversed" });
  if (o.shopShare) ledger(s, { ...base, type: "shop_share_reversed", amount: -o.shopShare, memo: "Store owner's share reversed" });
  ledger(s, { ...base, type: "holder_payable_reversed", amount: -o.net, memo: "Holder net reversed" });
  if (o.payout === "pending" || o.payout === "failed") {
    o.payout = "reversed";
    ledger(s, { ...base, type: "payout_reversed", amount: 0, financial: false, memo: "Unpaid payout cancelled" });
  } else if (o.payout === "settled") {
    ledger(s, { ...base, type: "holder_recovery", amount: o.net, financial: false, memo: "Already settled — amount owed back by holder" });
    notify(s, "holder", "Refund after settlement", `${o.ref}: ${o.net.toFixed(2)} EUR will be offset against future payouts (simulated).`, "/dashboard?tab=money");
    if (o.shopShare) {
      ledger(s, { ...base, type: "shop_recovery", amount: o.shopShare, financial: false, memo: "Shop share already settled — amount owed back by store owner" });
      notify(s, "owner", "Refund after settlement", `${o.ref}: your ${o.shopShare.toFixed(2)} EUR share will be offset against future payouts (simulated).`, "/owner-dashboard?tab=rent");
    }
  }
  o.payment = "refunded"; o.refundedAt = nowIso();
  o.refund.status = "approved"; o.refund.decidedAt = nowIso(); o.refund.restocked = restock; o.refund.note = note || undefined;
  const l = listingOf(s, o.listingId);
  if (restock) {
    if (isExpired(l)) fail("Returned goods are from an expired batch — can't restock. Approve without restock.");
    l.available += o.qty; l.sold -= o.qty; l.returned += o.qty; l.updatedAt = nowIso();
  } else {
    l.returned += o.qty;
  }
  audit(s, ROLE_LABEL[actor], "refund.approved", o.ref, `Full refund; ${restock ? `${o.qty} usable unit(s) restocked` : "goods not restocked"}`);
  if (o.channel !== "till") notify(s, "customer", "Refund approved", `${o.ref} fully refunded (simulated).`, `/orders/${o.id}`);
  notify(s, "holder", "Refund processed", `${o.ref} refunded${o.channel === "till" ? " at the store" : ""}${restock ? "; stock returned to shelf" : ""}.${o.channel === "till" && o.payout === "settled" ? ` You were already paid for it, so ${o.net.toFixed(2)} is owed back to the store.` : ""}`, "/dashboard?tab=orders");
}

export function requestPayout(s: State, orderId: string, actor: Role) {
  const o = orderOf(s, orderId);
  if (o.payment !== "captured") fail("Only captured, unrefunded sales can be paid out.");
  if (o.payout === "processing") fail("Payout already processing.");
  if (o.payout === "settled") fail("Payout already settled — duplicates are blocked.");
  if (o.payout !== "pending" && o.payout !== "failed") fail(`Payout is ${o.payout}.`);
  if (o.refund?.status === "requested") fail("Refund request open. Resolve it first.");
  o.payout = "processing"; o.payoutRequestedAt = nowIso();
  ledger(s, { type: "payout_initiated", amount: 0, financial: false, orderId: o.id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: o.listingId, memo: `Payout of ${o.net} sent to simulated provider — awaiting confirmation` });
  audit(s, ROLE_LABEL[actor], "payout.initiated", o.ref, `${o.net} EUR`);
  notify(s, "holder", "Settlement initiated", `${o.ref}: awaiting provider confirmation (simulated).`, "/dashboard?tab=money");
}

export function confirmPayout(s: State, orderId: string, success: boolean) {
  const o = orderOf(s, orderId);
  if (o.payout !== "processing") fail("Only processing payouts can be confirmed.");
  const base = { orderId: o.id, shopId: o.shopId, tokenId: o.tokenId, holderId: o.holderId, listingId: o.listingId };
  if (success) {
    if (s.ledger.some((e) => e.orderId === o.id && e.type === "payout_settled")) fail("Settlement already recorded.");
    o.payout = "settled"; o.settledAt = nowIso();
    ledger(s, { ...base, type: "payout_settled", amount: o.net, memo: "Simulated provider confirmed settlement" });
    if (o.shopShare) {
      ledger(s, { ...base, type: "shop_payout_settled", amount: o.shopShare, memo: "Store owner's share settled (simulated)" });
      notify(s, "owner", "Share of sales settled", `${o.ref}: ${o.shopShare.toFixed(2)} EUR settled to you (simulated).`, "/owner-dashboard?tab=rent");
    }
    notify(s, "holder", "Settlement completed", `${o.ref}: ${o.net.toFixed(2)} EUR settled (simulated).`, "/dashboard?tab=money");
  } else {
    o.payout = "failed"; o.payoutFailedAt = nowIso();
    ledger(s, { ...base, type: "payout_failed", amount: 0, financial: false, memo: "Simulated provider reported failure" });
    notify(s, "holder", "Settlement failed", `${o.ref}: simulated provider failure. It can be retried.`, "/dashboard?tab=money");
  }
  audit(s, `${ROLE_LABEL.admin} (simulated provider)`, success ? "payout.settled" : "payout.failed", o.ref, `${o.net} EUR to holder${o.shopShare ? `, ${o.shopShare} EUR to store owner` : ""}`);
}

export function markRead(s: State, role: Role, id?: string) {
  s.notifications.forEach((n) => { if (n.role === role && (!id || n.id === id)) n.read = true; });
}

export const _internal = { ledger, nextRef, snapshot, methodOk: (m: unknown) => methodOk(m), refOk: (r: unknown) => refOk(r), notifyShop };
export type { LedgerType };

// ---------- marketplace ----------
export function toggleSaved(s: State, shopId: string) {
  shopOf(s, shopId);
  s.saved = s.saved.includes(shopId) ? s.saved.filter((x) => x !== shopId) : [...s.saved, shopId];
}

export function reportShop(s: State, shopId: string, reason: string) {
  const shop = shopOf(s, shopId);
  if (!reason.trim()) fail("Say briefly what's wrong with this listing.");
  audit(s, ROLE_LABEL[s.role], "store.reported", shopId, `${shop.name}: ${reason.trim()}`);
  notify(s, "admin", "Listing reported", `${shop.name}: ${reason.trim()}`, "/admin?tab=stores");
}

// ---------- "I have a shop" applications ----------
export const VENUES = ["street", "mall", "airport", "hotel", "factory", "supermarket", "cafe", "other"] as const;
/** Categories where a best-before or expiry date is required before stock can be offered. */
export const DATED_CATEGORIES = ["food", "beauty"];
export const daysLeft = (expiry: string, from = today()) => Math.round((Date.parse(expiry) - Date.parse(from)) / 86400e3);
/** Minimum remaining shelf life InRaf accepts for near-expiry stock, so it can still be placed and sold safely. */
export const MIN_SHELF_LIFE_DAYS = 7;

export type OwnerRequestInput = Omit<OwnerRequest, "id" | "ref" | "createdAt" | "status" | "statusNote" | "userId" | "shopId"> & { shop?: ShopInput };

export function submitOwnerRequest(s: State, input: OwnerRequestInput): string {
  const b = input.business ?? ({} as OwnerRequest["business"]);
  if (!(VENUES as readonly string[]).includes(input.venue)) fail("Choose where your business is.");
  const offers = (input.offers ?? []).filter((o) => o === "rent" || o === "sell" || o === "surplus");
  if (!offers.length) fail("Choose at least one thing to offer: space, products or surplus stock.");
  if (!input.categories?.length && !input.otherCategory?.trim()) fail("Choose at least one product category.");
  if (![b.name, b.contact, b.city, b.address].every((x) => typeof x === "string" && x.trim())) fail("Add the business name, contact person, city and address.");
  if (!/^\+?[0-9 ()-]{7,20}$/.test(b.phone ?? "")) fail("Add a phone or WhatsApp number, with the country code.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email ?? "")) fail("Add a valid email address.");

  const spaces = (input.spaces ?? []).filter((a) => a.active);
  if (offers.includes("rent")) {
    if (!spaces.length) fail("Turn on at least one display area to rent out.");
    if (spaces.some((a) => !(a.units >= 1 && a.units <= 40) || !(a.price > 0 && a.price <= 5000))) fail("Each display area needs 1–40 units and a monthly price above zero.");
  }
  if (offers.includes("sell")) {
    if (!input.products?.length) fail("Add at least one product you want to sell.");
    if (input.products.some((p) => !p.name?.trim() || !(p.qty > 0) || !(p.price > 0))) fail("Each product needs a name, a quantity and a price.");
  }
  const t0 = today();
  if (offers.includes("surplus")) {
    if (!input.surplus?.length) fail("Add at least one surplus product.");
    for (const it of input.surplus) {
      if (!it.name?.trim() || !(it.qty > 0) || !(it.originalPrice > 0) || !(it.price > 0)) fail("Each surplus product needs a name, quantity, original price and selling price.");
      if (it.price > it.originalPrice) fail(`${it.name}: the selling price can't be above the original price.`);
      if (DATED_CATEGORIES.includes(it.category) && !it.expiry) fail(`${it.name}: add the expiry or best-before date.`);
      if (it.expiry) {
        const left = daysLeft(it.expiry, t0);
        if (left < 0) fail(`${it.name} has expired. Expired products can't be offered on InRaf.`);
        if (left < MIN_SHELF_LIFE_DAYS) fail(`${it.name} has ${left} day${left === 1 ? "" : "s"} left. InRaf needs at least ${MIN_SHELF_LIFE_DAYS} days of shelf life to place it safely.`);
      }
      if (it.made && it.expiry && it.made > it.expiry) fail(`${it.name}: the manufacturing date is after the expiry date.`);
    }
  }
  if ((input.services ?? []).some((x) => !(x.price >= 0))) fail("Service prices can't be negative.");

  const id = uid("req");
  const ref = nextRef(s, "APP");
  let shopId: string | undefined;
  if (offers.includes("rent") && input.shop) shopId = createShop(s, input.shop);
  const { shop: _shop, ...rest } = input;
  s.requests.push({
    ...rest, offers, spaces: offers.includes("rent") ? input.spaces ?? [] : [], airport: offers.includes("rent") ? input.airport : undefined, products: offers.includes("sell") ? input.products : [], surplus: offers.includes("surplus") ? input.surplus : [],
    services: input.services ?? [], id, ref, createdAt: nowIso(), status: "received", shopId,
  });
  audit(s, ROLE_LABEL.owner, "application.submitted", id, `${ref} ${b.name}: ${offers.join(", ")}`);
  notify(s, "admin", "New business application", `${b.name} (${b.city}) offers ${offers.map((o) => (o === "rent" ? "space" : o === "sell" ? "products" : "surplus stock")).join(", ")}.`, "/admin?tab=applications");
  notify(s, "owner", "Application received", `${ref} for ${b.name} is with the InRaf team for review.`, "/owner-dashboard");
  return id;
}

export function decideOwnerRequest(s: State, id: string, status: OwnerRequest["status"], note: string) {
  const r = s.requests.find((x) => x.id === id) ?? fail("Application not found.");
  if (!["in-review", "accepted", "declined"].includes(status)) fail("Invalid status.");
  r.status = status; r.statusNote = note || undefined;
  audit(s, ROLE_LABEL.admin, `application.${status}`, id, `${r.ref}: ${note || "no note"}`);
  notify(s, "owner", `Application ${status === "in-review" ? "in review" : status}`, `${r.ref} for ${r.business.name}.${note ? ` Note: ${note}` : ""}`, "/owner-dashboard");
}

// ---------- remote store operations: requests, incidents, deliveries, counts ----------
export const TASK_TYPES: Record<string, string> = {
  restock: msg("Restock products"), rearrange: msg("Rearrange products"), display: msg("Update the display"), "stock-check": msg("Check physical stock"),
  photo: msg("Photograph the shelf"), "expiry-check": msg("Check expiry dates"), "remove-damaged": msg("Remove damaged products"), clean: msg("Clean the shelf"),
  "price-update": msg("Update approved price labels"), "receive-delivery": msg("Receive an incoming delivery"), "prepare-collection": msg("Prepare stock for collection"),
  "missing-check": msg("Look for missing products"), count: msg("Full physical stock count"), "investigate-sales": msg("Investigate a sales discrepancy"), maintenance: msg("Report a maintenance issue"),
};
export const INCIDENT_TYPES: Record<string, string> = {
  missing: msg("Missing products"), damaged: msg("Damaged products"), theft: msg("Suspected theft"), "wrong-attribution": msg("Sale attributed wrongly"),
  "wrong-price": msg("Wrong price"), "unauthorised-removal": msg("Products removed without permission"), expired: msg("Expired products on the shelf"),
  "customer-return": msg("Customer return"), "refund-dispute": msg("Refund dispute"), "delivery-discrepancy": msg("Delivery discrepancy"),
  "shelf-damage": msg("Shelf damage"), "inventory-difference": msg("Inventory difference"), "wrong-deduction": msg("Wrong financial deduction"),
  "payment-dispute": msg("Payment dispute"), contract: msg("Contract disagreement"),
};
const OPEN: OpsStatus[] = ["submitted", "received", "in-progress", "on-hold", "awaiting-verification", "escalated"];
export const caseIsOpen = (c: OpsCase) => OPEN.includes(c.status);
const cleanPhotos = (p: unknown) => (Array.isArray(p) ? p.filter((x): x is string => typeof x === "string" && x.startsWith("data:image/")).slice(0, 6) : []);

function movement(s: State, l: Listing, type: StockMovement["type"], qty: number, o: { by: OpsActor; byName: string; source: StockMovement["source"]; note?: string; ref?: string; units?: number }) {
  s.movements.push({ id: uid("mov"), at: nowIso(), listingId: l.id, tokenId: l.tokenId, shopId: l.shopId, holderId: l.holderId, type, qty, units: o.units ?? Math.abs(qty), ref: o.ref, by: o.by, byName: o.byName, note: o.note, source: o.source });
}
const ownerName = (s: State, shopId: string) => shopOf(s, shopId).ownerName || "Store owner";

export function openCase(s: State, a: { kind: "task" | "incident"; type: string; tokenId: string; listingId?: string; orderId?: string; deliveryId?: string; priority?: "normal" | "urgent"; description: string; photos?: string[] }): string {
  const t = tokenOf(s, a.tokenId);
  if (t.released) fail("This shelf is no longer rented.");
  const types = a.kind === "incident" ? INCIDENT_TYPES : TASK_TYPES;
  if (!types[a.type]) fail("Choose what you need.");
  const desc = (a.description ?? "").trim();
  if (desc.length < 5) fail("Describe what you need in a few words.");
  if (desc.length > 1000) fail("Keep the description under 1,000 characters.");
  if (a.listingId && listingOf(s, a.listingId).tokenId !== t.id) fail("That product isn't on this shelf.");
  if (a.orderId && orderOf(s, a.orderId).tokenId !== t.id) fail("That order isn't from this shelf.");
  if (a.deliveryId && !s.deliveries.some((d) => d.id === a.deliveryId && d.tokenId === t.id)) fail("That delivery isn't for this shelf.");
  const shop = shopOf(s, t.shopId); const holder = holderOf(s, t.holderId);
  const ref = nextRef(s, a.kind === "incident" ? "INC" : "TSK");
  const count = a.type === "count" ? s.listings.filter((l) => l.tokenId === t.id && ["active", "inactive", "approved"].includes(l.status))
    .map((l) => ({ listingId: l.id, name: l.name, expected: l.available + reservedQty(s, l.id) })) : undefined;
  if (count && !count.length) fail("There are no products on this shelf to count.");
  const photos = cleanPhotos(a.photos);
  const c: OpsCase = {
    id: uid("case"), ref, kind: a.kind, type: a.type, tokenId: t.id, shopId: shop.id, holderId: holder.id, listingId: a.listingId, orderId: a.orderId, deliveryId: a.deliveryId,
    priority: a.priority === "urgent" ? "urgent" : "normal", description: desc, status: "submitted", createdAt: nowIso(), updatedAt: nowIso(),
    events: [{ at: nowIso(), by: "holder", byName: holder.name, action: "submitted", status: "submitted", note: desc, photos: photos.length ? photos : undefined }],
    evidence: photos.map((url) => ({ url, at: nowIso(), by: "holder" as const, byName: holder.name, caption: "Added with the request" })), count,
  };
  s.cases.push(c);
  audit(s, ROLE_LABEL.holder, `${a.kind}.opened`, ref, `${types[a.type]} · ${shelfLabel(shop, t.slot)}`);
  notify(s, "owner", a.kind === "incident" ? "Incident reported" : "New request from a maker", `${ref}: ${types[a.type]} on ${shelfLabel(shop, t.slot)}${c.priority === "urgent" ? " (urgent)" : ""}.`, "/owner-dashboard?tab=requests");
  if (a.kind === "incident") notify(s, "admin", "Incident reported", `${ref} at ${shop.name}: ${types[a.type]}.`, "/admin?tab=operations");
  return c.id;
}

/** Every step of a request or incident, by who may take it. Physical work is only "completed" once the maker accepts the store's evidence. */
export function caseAction(s: State, id: string, actor: OpsActor, actorName: string, action: string, p: { note?: string; photos?: string[]; assignee?: string; counts?: Record<string, number> } = {}) {
  const c = s.cases.find((x) => x.id === id) ?? fail("Request not found.");
  const note = (p.note ?? "").trim().slice(0, 1000);
  const photos = cleanPhotos(p.photos);
  const shop = shopOf(s, c.shopId);
  const label = (c.kind === "incident" ? INCIDENT_TYPES : TASK_TYPES)[c.type] ?? c.type;
  const set = (status: OpsStatus) => { c.status = status; };
  const allowed: Record<OpsActor, string[]> = {
    owner: ["receive", "start", "hold", "complete", "reject", "comment"],
    holder: ["accept", "concern", "cancel", "escalate", "comment"],
    admin: ["comment", "resolve", "reject"],
  };
  if (!allowed[actor].includes(action)) fail("You can't do that on this request.");
  if (!caseIsOpen(c) && action !== "comment") fail(`This request is already ${c.status}.`);
  switch (action) {
    case "receive": if (c.status !== "submitted") fail("Only new requests can be acknowledged."); set("received"); break;
    case "start":
      if (!["submitted", "received", "on-hold"].includes(c.status)) fail("This request can't be started now.");
      c.assignee = (p.assignee ?? "").trim().slice(0, 80) || c.assignee || actorName; set("in-progress"); break;
    case "hold": if (!note) fail("Say why it's on hold."); if (!["received", "in-progress"].includes(c.status)) fail("Only active requests can be put on hold."); set("on-hold"); break;
    case "complete": {
      if (!["received", "in-progress"].includes(c.status)) fail("Start the request before completing it.");
      if (!note) fail("Describe what was done.");
      if (c.type === "photo" && !photos.length) fail("Add at least one photo of the shelf.");
      if (c.count) {
        for (const line of c.count) {
          const n = p.counts?.[line.listingId];
          if (!Number.isInteger(n) || (n as number) < 0) fail(`Enter the counted quantity for ${line.name}.`);
          line.counted = n as number;
        }
      }
      c.resolution = note; set("awaiting-verification"); break;
    }
    case "reject": if (!note) fail("Say why."); set("rejected"); break;
    case "accept": if (c.status !== "awaiting-verification") fail("There's nothing to accept yet."); set(c.kind === "incident" ? "resolved" : "completed"); break;
    case "concern": if (c.status !== "awaiting-verification") fail("You can raise a concern once the store says it's done."); if (!note) fail("Say what isn't right."); set("in-progress"); break;
    case "cancel": if (!["submitted", "received"].includes(c.status)) fail("Work has started: raise a concern or escalate instead."); set("cancelled"); break;
    case "escalate": if (!note) fail("Say why you're escalating."); set("escalated"); break;
    case "resolve": if (!note) fail("Write the resolution."); c.resolution = note; set("resolved"); break;
    case "comment": if (!note && !photos.length) fail("Write a message or add a photo."); break;
  }
  c.updatedAt = nowIso();
  c.events.push({ at: nowIso(), by: actor, byName: actorName, action, status: action === "comment" ? undefined : c.status, note: note || undefined, photos: photos.length ? photos : undefined });
  photos.forEach((url) => c.evidence.push({ url, at: nowIso(), by: actor, byName: actorName, caption: action === "complete" ? "Completion evidence" : undefined }));
  audit(s, ROLE_LABEL[actor === "holder" ? "holder" : actor === "owner" ? "owner" : "admin"], `${c.kind}.${action}`, c.ref, `${label}: ${note || c.status}`);
  const tell = (r: Role, title: string) => notify(s, r, title, `${c.ref} (${label}) at ${shop.name}${note ? `: ${note}` : ""}`, r === "owner" ? "/owner-dashboard?tab=requests" : r === "admin" ? "/admin?tab=operations" : "/dashboard?tab=requests");
  if (actor !== "holder") tell("holder", action === "complete" ? "Store says it's done: please check" : action === "comment" ? "New message on your request" : `Request ${c.status}`);
  if (actor !== "owner") tell("owner", action === "comment" ? "New message on a request" : action === "concern" ? "The maker raised a concern" : `Request ${c.status}`);
  if (action === "escalate") tell("admin", "Request escalated to InRaf");
}

/** Apply a completed physical count to the maker's stock. Differences become count adjustments — never sales, losses or damage without evidence. */
export function applyCount(s: State, id: string, note: string) {
  const c = s.cases.find((x) => x.id === id) ?? fail("Count not found.");
  if (c.type !== "count" || !c.count) fail("That isn't a stock count.");
  if (c.status !== "completed") fail("Accept the count first.");
  if (c.countAppliedAt) fail("This count was already applied.");
  if (!note.trim()) fail("Say why you're adjusting your stock.");
  const holder = holderOf(s, c.holderId);
  for (const line of c.count) {
    const l = listingOf(s, line.listingId);
    const reserved = reservedQty(s, l.id);
    const target = Math.max(0, (line.counted ?? 0) - reserved);
    const diff = target - l.available;
    if (diff === 0) continue;
    l.available = target; l.updatedAt = nowIso();
    movement(s, l, "count-adjustment", diff, { by: "holder", byName: holder.name, source: "physical-count", ref: c.ref, note: `${note.trim()} (expected ${line.expected}, counted ${line.counted})` });
  }
  c.countAppliedAt = nowIso();
  c.events.push({ at: nowIso(), by: "holder", byName: holder.name, action: "count applied", note: note.trim() });
  audit(s, ROLE_LABEL.holder, "count.applied", c.ref, note.trim());
}

export function recordDelivery(s: State, a: { tokenId: string; lines: { listingId: string; expected: number }[]; carrier?: string; tracking?: string; expectedOn?: string; note?: string }): string {
  const t = tokenOf(s, a.tokenId);
  if (t.released) fail("This shelf is no longer rented.");
  const lines = (a.lines ?? []).filter((x) => x && x.expected);
  if (!lines.length) fail("Add at least one product and quantity.");
  const shop = shopOf(s, t.shopId);
  const out = lines.map((x) => {
    const l = listingOf(s, x.listingId);
    if (l.tokenId !== t.id) fail("A product in this delivery isn't on this shelf.");
    if (!["active", "inactive", "approved"].includes(l.status)) fail(`${l.name} must be approved by the store before stock can be sent.`);
    if (!Number.isInteger(x.expected) || x.expected < 1 || x.expected > 10000) fail(`Enter a whole quantity for ${l.name}.`);
    return { listingId: l.id, name: l.name, expected: x.expected };
  });
  if (a.expectedOn && !/^\d{4}-\d{2}-\d{2}$/.test(a.expectedOn)) fail("Invalid expected date.");
  const d: Delivery = { id: uid("dlv"), ref: nextRef(s, "DLV"), tokenId: t.id, shopId: shop.id, holderId: t.holderId, carrier: a.carrier?.trim().slice(0, 80) || undefined, tracking: a.tracking?.trim().slice(0, 80) || undefined, expectedOn: a.expectedOn || undefined, note: a.note?.trim().slice(0, 500) || undefined, lines: out, status: "expected", createdAt: nowIso() };
  s.deliveries.push(d);
  audit(s, ROLE_LABEL.holder, "delivery.registered", d.ref, `${out.reduce((n, x) => n + x.expected, 0)} units to ${shelfLabel(shop, t.slot)}`);
  notify(s, "owner", "Delivery on its way", `${d.ref}: ${out.reduce((n, x) => n + x.expected, 0)} units for ${shelfLabel(shop, t.slot)}${d.expectedOn ? `, expected ${d.expectedOn}` : ""}.`, "/owner-dashboard?tab=requests");
  return d.id;
}

export function cancelDelivery(s: State, id: string) {
  const d = s.deliveries.find((x) => x.id === id) ?? fail("Delivery not found.");
  if (d.status !== "expected") fail("This delivery was already received.");
  d.status = "cancelled";
  audit(s, ROLE_LABEL.holder, "delivery.cancelled", d.ref, "Cancelled by the maker");
  notify(s, "owner", "Delivery cancelled", `${d.ref} won't arrive.`, "/owner-dashboard?tab=requests");
}

/** The store confirms what physically arrived. Good units go on the shelf; damaged and missing units are recorded, not added. */
export function receiveDelivery(s: State, id: string, a: { lines: { listingId: string; received: number; damaged: number }[]; note?: string; photos?: string[] }) {
  const d = s.deliveries.find((x) => x.id === id) ?? fail("Delivery not found.");
  if (d.status !== "expected") fail(`This delivery is ${d.status}.`);
  const shop = shopOf(s, d.shopId); const who = ownerName(s, d.shopId);
  let added = 0;
  for (const line of d.lines) {
    const r = a.lines?.find((x) => x.listingId === line.listingId);
    const rec = r?.received ?? -1, dmg = r?.damaged ?? 0;
    if (!Number.isInteger(rec) || rec < 0 || !Number.isInteger(dmg) || dmg < 0) fail(`Enter the quantities received for ${line.name}.`);
    if (rec + dmg > line.expected) fail(`${line.name}: received plus damaged can't exceed the ${line.expected} expected.`);
    added += rec;
  }
  if (shelfUnits(s, d.tokenId) + added > shop.shelf.capacity) fail(`The shelf holds ${shop.shelf.capacity} units: there isn't room for all of this delivery.`);
  for (const line of d.lines) {
    const r = a.lines.find((x) => x.listingId === line.listingId)!;
    line.received = r.received; line.damaged = r.damaged;
    const l = listingOf(s, line.listingId);
    if (r.received) { l.available += r.received; l.initialQty += r.received; l.updatedAt = nowIso(); movement(s, l, "delivery-received", r.received, { by: "owner", byName: who, source: "store-reported", ref: d.ref }); }
    if (r.damaged) movement(s, l, "delivery-damaged", 0, { by: "owner", byName: who, source: "store-reported", ref: d.ref, units: r.damaged, note: "Arrived damaged: not put on sale" });
  }
  const short = d.lines.some((x) => (x.received ?? 0) < x.expected);
  d.status = short ? "partial" : "received"; d.receivedAt = nowIso(); d.receivedBy = who; d.receiptNote = a.note?.trim().slice(0, 500) || undefined; d.photos = cleanPhotos(a.photos);
  audit(s, ROLE_LABEL.owner, "delivery.received", d.ref, `${added} units put on the shelf${short ? ", with shortfall or damage" : ""}`);
  notify(s, "holder", short ? "Delivery received with differences" : "Delivery received", `${d.ref}: ${added} units are on your shelf${short ? ". Check the differences and report an incident if needed" : ""}.`, "/dashboard?tab=deliveries");
}
