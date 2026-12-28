/**
 * What makes a rental trustworthy, as records: what the owner declares, what InRaf checked and when, a maker's
 * certificates, the shelf's condition at the start and the end, and reviews after a real rental.
 * A fact is always one of two things: said by the person it is about, or checked by InRaf with a date.
 */
import { msg } from "../i18n/core";
import { contractStatus, executedVersion, invoiceStatus } from "./selectors";
import { contractOf, fail, holderOf, notify, audit, shopOf } from "./ops";
import { nowIso, today, addDays } from "./util";
import { spotInfo } from "./units";
import { placeOf } from "./opportunities";
import type { Certificate, Contract, Handover, HandoverPhase, Shop, ShopCheckKey, ShopTrust, SpotFacts, State, TrustRecord } from "./types";

export const SHOP_CHECKS: { id: ShopCheckKey; label: string }[] = [
  { id: "registration", label: msg("Business registration") },
  { id: "license", label: msg("Trade licence") },
  { id: "visited", label: msg("Visited by InRaf") },
  { id: "spaces", label: msg("Real sizes and photos") },
  { id: "traffic", label: msg("Number of shoppers") },
];
export const WHO = [{ id: "shop", label: msg("The shop") }, { id: "maker", label: msg("The maker") }, { id: "both", label: msg("Both, as agreed") }] as const;
export const HOW_OFTEN = [{ id: "weekly", label: msg("Every week") }, { id: "monthly", label: msg("Every month") }] as const;
export const CONDITIONS = [{ id: "good", label: msg("Good") }, { id: "marks", label: msg("Small marks") }, { id: "damaged", label: msg("Damaged") }] as const;
export const CERT_KINDS = [
  { id: "food", label: msg("Food business registration") }, { id: "beauty", label: msg("Cosmetic safety report") },
  { id: "safety", label: msg("Product safety certificate") }, { id: "organic", label: msg("Organic certificate") }, { id: "other", label: msg("Other certificate") },
] as const;
/** What shops usually ask for, by kind of product. A reminder, not legal advice. */
export const CERT_HINT: Record<string, string> = {
  food: msg("Usually needed: food business registration, ingredients, allergens and expiry date on the label."),
  drinks: msg("Usually needed: food business registration, ingredients, allergens and expiry date on the label."),
  beauty: msg("Usually needed: a cosmetic safety report, and ingredients on the label."),
  alcohol: msg("Usually needed: a licence to sell alcohol, for the maker and the shop."),
};
export const needsCertificate = (category?: string) => !!category && category in CERT_HINT;
export const REVIEW_AFTER_DAYS = 30;

const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || undefined;
const pick = <T extends string>(v: unknown, list: readonly { id: T }[]): T | undefined => list.find((x) => x.id === v)?.id;
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined);
const photo = (v: unknown) => {
  if (v === undefined || v === "") return undefined;
  if (typeof v !== "string" || v.length > 400_000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)) fail("Pictures must be JPEG, PNG or WebP, and not too large.");
  return v as string;
};

/** Same content, whatever order the fields are in: the database gives them back in its own order. */
const key = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x)) ?? "";

const drop = (shop: Shop, ...keys: ShopCheckKey[]) => { if (shop.checks) for (const k of keys) delete shop.checks[k]; };
/** A check covers what InRaf saw. When that changes, the check goes. Called after every change to a shop. */
export function lapseChecks(before: Shop, shop: Shop) {
  if (before.registration !== shop.registration || before.ownerName !== shop.ownerName) drop(shop, "registration");
  if (before.name !== shop.name) drop(shop, "registration", "license");
  if (before.address !== shop.address || before.city !== shop.city) drop(shop, "visited", "traffic", "license");
  const sizes = (s: Shop) => key([s.shelf, (s.spaces ?? []).filter((x) => x.active).map((x) => [x.id, x.size])]);
  if (sizes(before) !== sizes(shop)) drop(shop, "spaces");
  if (before.listing.footTraffic !== shop.listing.footTraffic) drop(shop, "traffic");
}

/** The trust form also holds two facts kept with the listing: shoppers a day, and what sells well. */
export type ShopTrustInput = Partial<ShopTrust> & { footTraffic?: number; sellsWell?: string };
export function updateShopTrust(s: State, id: string, a: ShopTrustInput) {
  const shop = shopOf(s, id);
  if (shop.seeded) fail("Seeded sample stores are read-only.");
  const was = shop.trust ?? {};
  const number = text(a.license?.number, 60);
  if (!number && (text(a.license?.issuer, 80) || day(a.license?.until))) fail("Add the licence number, or clear who issued it and its date.");
  if (a.footTraffic !== undefined && !(Number.isInteger(a.footTraffic) && a.footTraffic >= 0 && a.footTraffic <= 100_000)) fail("Shoppers a day must be a whole number, or empty.");
  shop.trust = {
    license: number ? { number, issuer: text(a.license?.issuer, 80), until: day(a.license?.until) } : undefined,
    showRegistration: a.showRegistration === true, trial: a.trial === true,
    busy: text(a.busy, 120), customers: text(a.customers, 160), sells: text(a.sells, 160),
    payment: pick(a.payment, WHO), restock: pick(a.restock, WHO), reports: pick(a.reports, HOW_OFTEN), spots: was.spots,
  };
  if (a.footTraffic !== undefined && a.footTraffic !== shop.listing.footTraffic) { shop.listing.footTraffic = a.footTraffic; drop(shop, "traffic"); }
  if (a.sellsWell !== undefined) shop.listing.sellsWell = text(a.sellsWell, 160) ?? "";
  if (key(was.license) !== key(shop.trust.license)) drop(shop, "license");
  audit(s, "Store owner", "store.trust_updated", id, "Facts for makers updated");
}

/** One space at a time, because each can carry a photo. */
export function setSpotFacts(s: State, id: string, spot: string, a: SpotFacts) {
  const shop = shopOf(s, id);
  if (shop.seeded) fail("Seeded sample stores are read-only.");
  if (!spotInfo(placeOf(shop), spot)) fail("Unknown space for this kind of place.");
  const was = shop.trust?.spots?.[spot], p = photo(a?.photo), on = day(a?.takenOn);
  if (p && !on) fail("Add the date the photo was taken.");
  if (p && on! > today()) fail("The photo can't be from the future.");
  (shop.trust ??= {}).spots = { ...shop.trust.spots, [spot]: { photo: p, takenOn: p ? on : undefined, light: a?.light === true, socket: a?.socket === true, locks: a?.locks === true } };
  if (was?.photo !== p || was?.takenOn !== (p ? on : undefined)) drop(shop, "spaces");
  audit(s, "Store owner", "store.space_facts", id, `${spot}: ${p ? `photo from ${on}` : "no photo"}`);
}

export function setShopCheck(s: State, id: string, key: ShopCheckKey, on: boolean, by: string) {
  const shop = shopOf(s, id);
  if (!SHOP_CHECKS.some((x) => x.id === key)) fail("Unknown check.");
  if (on && key === "registration" && !shop.registration.trim()) fail("The owner hasn't added this yet.");
  if (on && key === "license" && !shop.trust?.license) fail("The owner hasn't added this yet.");
  if (on && key === "traffic" && !shop.listing.footTraffic) fail("The owner hasn't added this yet.");
  if (on) (shop.checks ??= {})[key] = { at: today(), by }; else drop(shop, key);
  audit(s, "Platform admin", on ? "store.checked" : "store.check_removed", id, `${key} · ${by}`);
}

/** The maker's certificate for one product, trimmed. One without a number is refused, so nothing typed is lost in silence. */
export function cleanCertificate(c: unknown): Certificate | undefined {
  if (!c) return undefined;
  const x = c as Partial<Certificate>, number = text(x.number, 60);
  if (!number) fail("Add the certificate's number, or remove the certificate.");
  return number ? { kind: pick(x.kind, CERT_KINDS) ?? "other", number, issuer: text(x.issuer, 80), until: day(x.until) } : undefined;
}
export const certExpired = (c: Certificate) => !!c.until && c.until < today();

export function setCertificateCheck(s: State, contractId: string, i: number, on: boolean, by: string) {
  const c = contractOf(s, contractId), cert = c.application?.products?.[i]?.certificate;
  if (!cert) return fail("There is no certificate for this product.");
  if (on && certExpired(cert)) fail("This certificate has expired.");
  cert.checked = on ? { at: today(), by } : undefined;
  audit(s, "Platform admin", on ? "certificate.checked" : "certificate.check_removed", c.ref, `${cert.number} · ${by}`);
}

const other = (by: "owner" | "holder") => (by === "owner" ? "holder" as const : "owner" as const);
/** Agreement clause 10: both sides record the shelf's condition at the start and at the end. */
export function recordHandover(s: State, contractId: string, phase: HandoverPhase, by: "owner" | "holder", a: { condition?: unknown; units?: unknown; note?: unknown }) {
  const c = contractOf(s, contractId);
  if (phase !== "start" && phase !== "end") fail("Choose the start or the end of the rental.");
  if (!executedVersion(c)) fail("Record this once the agreement is signed by both sides.");
  if (phase === "end" && !c.handovers?.start) fail("Record the start of the rental first.");
  if (c.handovers?.[phase]?.confirmed) fail("Both sides already confirmed this record.");
  if (c.handovers?.[phase] && c.handovers[phase]!.by !== by) fail("The other side already recorded this. Confirm it, or say what is different.");
  if (phase === "start" && c.handovers?.end) fail("The end of the rental is already recorded.");
  const condition = pick(a.condition, CONDITIONS), units = Number(a.units), note = text(a.note, 400);
  if (!condition) return fail("Choose the shelf's condition.");
  if (!Number.isInteger(units) || units < 0 || units > 100_000) fail("Count the products on the shelf (0 or more).");
  if (condition !== "good" && !note) fail("Describe the marks or damage.");
  (c.handovers ??= {})[phase] = { by, at: nowIso(), condition, units, note };
  audit(s, by === "owner" ? "Store owner" : "Token holder", "handover.recorded", c.ref, `${phase}: ${condition}, ${units} products`);
  notify(s, other(by), "Shelf record to confirm", `${c.ref}: check the shelf's condition and the number of products, then confirm.`, `/contracts/${c.id}`);
}
export function answerHandover(s: State, contractId: string, phase: HandoverPhase, by: "owner" | "holder", ok: boolean, note: unknown) {
  const c = contractOf(s, contractId), h = c.handovers?.[phase];
  if (!h) return fail("Nothing is recorded yet.");
  if (h.by === by) fail("The other side confirms this record.");
  if (h.confirmed) fail("Both sides already confirmed this record.");
  const why = text(note, 400);
  if (!ok && !why) fail("Say what is different.");
  if (ok) { h.confirmed = { at: nowIso(), by }; delete h.disputed; } else h.disputed = { at: nowIso(), by, note: why! };
  audit(s, by === "owner" ? "Store owner" : "Token holder", ok ? "handover.confirmed" : "handover.disputed", c.ref, `${phase}${why ? `: ${why}` : ""}`);
  notify(s, h.by, ok ? "Shelf record confirmed" : "Shelf record questioned", ok ? `${c.ref}: both sides now agree on the shelf's condition.` : `${c.ref}: the other side sees it differently: ${why}`, `/contracts/${c.id}`);
}

/** Reviews exist only for a signed rental that ended, or has run for a month. */
export function canReview(c: Contract) {
  const ex = executedVersion(c), first = c.versions.find((v) => v.status === "executed" || v.status === "superseded") ?? ex;
  if (!ex || !first || first.snapshot.terms.start > today()) return false;
  return addDays(first.snapshot.terms.start, REVIEW_AFTER_DAYS) <= today() || contractStatus(c) === "expired";
}
export function addReview(s: State, contractId: string, by: "owner" | "holder", a: { stars?: unknown; text?: unknown }) {
  const c = contractOf(s, contractId), stars = Number(a.stars);
  if (!canReview(c)) fail("Reviews open a month after the rental starts, or when it ends.");
  if (c.reviews?.[by]) fail("You already reviewed this rental.");
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) fail("Choose 1 to 5 stars.");
  (c.reviews ??= {})[by] = { stars, text: text(a.text, 500), at: today() };
  audit(s, by === "owner" ? "Store owner" : "Token holder", "review.added", c.ref, `${stars}/5`);
  notify(s, other(by), "New review", `${c.ref}: the other side reviewed this rental.`, `/contracts/${c.id}`);
}

const recordFrom = (s: State, list: Contract[], by: "owner" | "holder"): TrustRecord => {
  const signed = list.filter((c) => executedVersion(c)), stars = signed.flatMap((c) => (c.reviews?.[by] ? [c.reviews[by]!.stars] : []));
  const ids = new Set(signed.map((c) => c.id)), due = s.invoices.filter((i) => ids.has(i.contractId) && !i.voidedAt && (i.paidAt || invoiceStatus(i) === "overdue"));
  return { rentals: signed.length, finished: signed.filter((c) => contractStatus(c) === "expired").length, reviews: stars.length, stars: stars.length ? Math.round(stars.reduce((a, b) => a + b, 0) / stars.length * 10) / 10 : undefined,
    due: due.length, onTime: due.filter((i) => i.paidAt && (i.reported?.paidOn ?? i.paidAt).slice(0, 10) <= i.dueDate).length };
};
/** Counted from real records on InRaf. The server sends it with a shop, because others can't read its contracts. */
export const shopRecord = (s: State, shop: Shop): TrustRecord => { const { due: _d, onTime: _o, ...r } = recordFrom(s, s.contracts.filter((c) => c.shopId === shop.id), "holder"); return r; };
export const makerRecord = (s: State, holderId: string): TrustRecord => recordFrom(s, s.contracts.filter((c) => c.holderId === holderId), "owner");
export const makerSince = (s: State, holderId: string) => { void holderOf(s, holderId); return s.contracts.filter((c) => c.holderId === holderId).map((c) => c.createdAt).sort()[0]; };
export type { Handover };
