/**
 * The facts shown inside the 3D shop, in the reader's language: about the shop, each space, and a rental.
 * Every line says where it comes from: checked by InRaf (with the date), said by the person, or not given yet.
 */
import type { SpaceId } from "../walkin/spaces";
import { t, tm } from "../i18n/core";
import { categoryLabel } from "./data";
import { contractStatus, executedVersion, invoiceStatus, latestVersion } from "./selectors";
import { groupsOf } from "./walkin-shop";
import { CERT_KINDS, CONDITIONS, HOW_OFTEN, WHO, certExpired, makerRecord, needsCertificate } from "./trust";
import { daysUntil, eur, fmtDate, today } from "./util";
import type { Certificate, Check, Contract, Holder, Shop, ShopSpot, State, TrustRecord, VenueType } from "./types";

export type Mark = "ok" | "said" | "none" | "bad";
export interface Fact { k: string; v: string; note?: string; is: Mark }
export interface Section { title: string; rows: Fact[] }
export interface FactCard { kicker: string; title: string; lines: string[]; /** a check by InRaf, with its date */ ok?: string }
export interface SpaceFacts {
  size?: string; dims?: [string, string]; photo?: { url: string; text: string }; time?: { from: string; to: string; text: string; part: number };
  sections: Section[]; who?: FactCard; cert?: FactCard; /** this viewer may open the space although it is taken */ open?: boolean; key?: string;
}
export interface ShopFacts { title: string; button: string; licence?: FactCard; sections: Section[]; key: string }
export interface WalkInInfo { even: string; shop?: ShopFacts; spaces: Partial<Record<SpaceId, SpaceFacts>> }

const nameOf = (list: readonly { id: string; label: string }[], id?: string) => { const x = list.find((y) => y.id === id); return x && t(x.label); };
const checked = (c?: Check) => (c ? t("Checked by InRaf on {date}", { date: fmtDate(c.at) }) : undefined);
/** One line that InRaf can check, falling back to who said it. */
const claim = (k: string, v: string | undefined, c: Check | undefined, by: string): Fact => (v ? { k, v, note: checked(c) ?? by, is: c ? "ok" : "said" } : { k, v: t("Not given yet"), is: "none" });
const said = (k: string, v: string | undefined, note?: string): Fact => (v ? { k, v, note, is: "said" } : { k, v: t("Not given yet"), is: "none" });
export const factKey = () => t("A green tick means InRaf checked it or it is on record here. A circle means the shop or the maker says so.");
export const EVEN = () => t("At {price} each, selling {n} a month covers the rent and the InRaf fee, before your own costs.", { price: "{price}", n: "{n}" });
const stars = (r: TrustRecord) => t("{stars} of 5, from {count} review", { stars: r.stars ?? 0, count: r.reviews }, "{stars} of 5, from {count} reviews");

export function shopFacts(shop: Shop, record?: TrustRecord): ShopFacts {
  const T = shop.trust ?? {}, C = shop.checks ?? {}, by = t("Said by the shop"), hidden = t("On file with InRaf. You see it once you ask for a shelf here.");
  const licence = T.license, expired = !!licence?.until && licence.until < today();
  const terms = shop.terms, r = record ?? shop.record;
  return {
    title: t("About this shop"), button: t("About the shop"), key: factKey(),
    licence: shop.registration || licence
      ? { kicker: licence ? t("Trade licence") : t("Business registration"), title: shop.name, lines: [shop.ownerName, licence ? licence.number : shop.registration, ...(licence?.until ? [t("Valid until {date}", { date: fmtDate(licence.until) })] : []), shop.city].filter(Boolean), ok: expired ? undefined : checked(licence ? C.license : C.registration) }
      : { kicker: t("Shop owner"), title: shop.name, lines: [shop.ownerName, shop.city].filter(Boolean), ok: checked(C.registration) },
    sections: [
      { title: t("Who runs this shop"), rows: [
        said(t("Shop owner"), shop.ownerName),
        shop.registration ? claim(t("Business registration"), shop.registration, C.registration, by) : { k: t("Business registration"), v: hidden, note: checked(C.registration), is: C.registration ? "ok" : "said" },
        licence ? { ...claim(t("Trade licence"), [licence.number, licence.issuer].filter(Boolean).join(" · "), expired ? undefined : C.license, by), ...(expired ? { note: t("Expired on {date}", { date: fmtDate(licence.until) }), is: "bad" as const } : {}) }
          : C.license || T.licenseOnFile ? { k: t("Trade licence"), v: hidden, note: C.license ? checked(C.license) : by, is: C.license ? "ok" : "said" } : said(t("Trade licence"), undefined),
        said(t("Address"), [shop.address, shop.city].filter((x, i, l) => x && !(i && l[0]?.includes(x))).join(", ")),
        C.visited ? { k: t("Visited by InRaf"), v: fmtDate(C.visited.at), is: "ok" } : { k: t("Visited by InRaf"), v: t("Not yet"), is: "none" },
      ] },
      { title: t("Who comes here"), rows: [
        claim(t("Shoppers a day"), shop.listing.footTraffic ? t("About {count} a day", { count: shop.listing.footTraffic }) : undefined, C.traffic, by),
        said(t("Busiest times"), T.busy, by), said(t("Typical customers"), T.customers, by), said(t("Opening hours"), shop.hours, by), said(t("The shop also sells"), T.sells, by),
      ] },
      { title: t("How it works here"), rows: [
        said(t("Who takes the customer's payment"), nameOf(WHO, T.payment), by), said(t("Who refills the shelf"), nameOf(WHO, T.restock), by),
        said(t("The shop shares your sales"), nameOf(HOW_OFTEN, T.reports), by),
        said(t("Shortest rental"), T.trial ? t("1 month the first time, later at least {count}", { count: terms.months }) : t("{count} month", { count: terms.months }, "{count} months")),
      ] },
      { title: t("If something goes wrong"), rows: [
        { k: t("Lost or damaged products"), v: /^Token holder bears risk/.test(terms.liability ?? "Token holder bears risk") ? t("The maker carries the risk, unless the shop was careless. Either side can ask for a stock count.") : tm(terms.liability), is: "said" },
        { k: t("Condition of the shelf"), v: t("Both sides record it at the start and at the end, with photos."), is: "said" },
        { k: t("Late rent"), v: t("{days} extra days, then {pct}% is added", { days: terms.graceDays, pct: terms.lateFeePct }), is: "said" },
        { k: t("Leaving early"), v: t("{count} days' notice", { count: terms.noticeDays ?? 30 }), is: "said" },
        { k: t("Full terms"), v: t("The signed agreement decides."), is: "said" },
      ] },
      { title: t("Track record on InRaf"), rows: [
        { k: t("Signed rentals"), v: r?.rentals ? String(r.rentals) : t("None yet"), is: r?.rentals ? "ok" : "none" },
        r?.reviews ? { k: t("Reviews from makers"), v: stars(r), note: t("Only after a real rental"), is: "ok" } : { k: t("Reviews from makers"), v: t("None yet"), is: "none" },
      ] },
    ],
  };
}

const cmText = (z: { w: number; h: number; d: number }) => t("{w} by {d} cm, {h} cm high", { w: z.w, d: z.d, h: z.h });
/** The real space, as the owner measured and photographed it. */
export function spotFacts(shop: Shop, spot: ShopSpot): SpaceFacts {
  const f = shop.trust?.spots?.[spot.id], C = shop.checks?.spaces, by = t("Said by the shop"), z = spot.size;
  const yes = (k: string, v?: boolean): Fact => (f ? { k, v: v ? t("Yes") : t("No"), is: "said" } : { k, v: t("Not given yet"), is: "none" });
  return {
    size: cmText(z), dims: [t("{n} cm wide", { n: z.w }), t("{n} cm high", { n: z.h })],
    photo: f?.photo ? { url: f.photo, text: t("The real space, photographed on {date}", { date: fmtDate(f.takenOn) }) } : undefined,
    sections: [
      { title: t("The real space"), rows: [
        { k: t("Real size"), v: cmText(z), note: checked(C) ?? by, is: C ? "ok" : "said" },
        ...(f?.photo ? [] : [{ k: t("Photo of the real space"), v: t("Not given yet"), is: "none" as const }]),
        yes(t("Has its own light"), f?.light), yes(t("Has a power socket"), f?.socket), yes(t("Can be locked"), f?.locks),
      ] },
      { title: t("Paid at the start"), rows: [
        { k: t("First month's rent"), v: eur(spot.price), note: t("Paid straight to the shop"), is: "said" },
        shop.terms.deposit > 0 ? { k: t("Deposit"), v: eur(shop.terms.deposit), note: t("Returned when the rental ends, less any proven damage or unpaid rent"), is: "said" } : { k: t("Deposit"), v: t("None"), is: "said" },
      ] },
    ],
    key: factKey(),
  };
}

export function certificateFact(name: string, category: string | undefined, c?: Certificate): Fact {
  if (!c) return needsCertificate(category) ? { k: name, v: t("No certificate added"), note: t("Usually needed for {category}", { category: categoryLabel(category!) }), is: "bad" } : { k: name, v: t("No certificate added"), is: "none" };
  const v = `${nameOf(CERT_KINDS, c.kind)}: ${[c.number, c.issuer].filter(Boolean).join(" · ")}`;
  if (certExpired(c)) return { k: name, v, note: t("Expired on {date}", { date: fmtDate(c.until) }), is: "bad" };
  return { k: name, v, note: [checked(c.checked) ?? t("Said by the maker"), c.until && t("Valid until {date}", { date: fmtDate(c.until) })].filter(Boolean).join(" · "), is: c.checked ? "ok" : "said" };
}

/** Everything both sides of one rental should see on the shelf. Only ever built for its two sides and InRaf. */
export function rentalFacts(st: State, c: Contract, shop: Shop, holder: Holder, side: "owner" | "holder" | "admin", record?: TrustRecord): SpaceFacts {
  const status = contractStatus(c), v = executedVersion(c) ?? latestVersion(c), T = v.snapshot.terms, a = c.application, signed = status !== "awaiting";
  const first = c.versions.find((x) => x.status === "executed" || x.status === "superseded") ?? v, from = first.snapshot.terms.start;
  const you = (name: string, mine: boolean) => (mine ? t("{name} (you)", { name }) : name), brand = a?.brand || holder.profile?.brand || holder.name, r = record ?? holder.record;
  const inv = st.invoices.filter((i) => i.contractId === c.id && !i.voidedAt), rentInv = inv.filter((i) => i.kind === "rent"), dep = inv.find((i) => i.kind === "deposit"), next = rentInv.filter((i) => !i.paidAt).sort((x, y) => x.dueDate.localeCompare(y.dueDate))[0];
  const late = !!next && invoiceStatus(next) === "overdue", left = daysUntil(T.end), all = Math.max(1, (Date.parse(T.end) - Date.parse(from)) / 86_400_000);
  const reg = a?.registration || (v.snapshot.holder.registration && !/^(DEMO|—)/.test(v.snapshot.holder.registration) ? v.snapshot.holder.registration : ""), shopReg = shop.registration || v.snapshot.store.registration;
  const hand = (p: "start" | "end"): Fact => { const h = c.handovers?.[p], k = p === "start" ? t("Shelf at the start") : t("Shelf at the end"); if (!h) return { k, v: t("Not recorded yet"), is: "none" };
    return { k, v: `${nameOf(CONDITIONS, h.condition)} · ${t("{count} product counted", { count: h.units }, "{count} products counted")}`, note: h.confirmed ? t("Confirmed by both sides on {date}", { date: fmtDate(h.confirmed.at) }) : h.disputed ? t("Questioned: {note}", { note: h.disputed.note }) : t("Waiting for the other side to confirm"), is: h.confirmed ? "ok" : h.disputed ? "bad" : "said" }; };
  const certs = (a?.products ?? []).filter((p) => p.certificate), one = certs.find((p) => p.certificate!.checked) ?? certs[0];
  const word = status === "awaiting" ? t("Requested, not signed yet") : status === "active" ? t("Signed by both sides") : status === "terminated" ? t("Ended early") : t("Finished");
  return {
    open: true, size: cmText({ w: v.snapshot.shelf.spec.widthCm, d: v.snapshot.shelf.spec.depthCm, h: v.snapshot.shelf.spec.heightCm }), dims: [t("{n} cm wide", { n: v.snapshot.shelf.spec.widthCm }), t("{n} cm high", { n: v.snapshot.shelf.spec.heightCm })],
    time: { from: fmtDate(from), to: fmtDate(T.end), part: signed ? Math.min(1, Math.max(0, (Date.now() - Date.parse(from)) / 86_400_000 / all)) : 0,
      text: c.terminatedAt ? t("Ended early on {date}", { date: fmtDate(c.terminatedAt) }) : !signed ? t("Asked for these dates") : from > today() ? t("Starts in {count} day", { count: daysUntil(from) }, "Starts in {count} days") : left < 0 ? t("Finished") : t("{count} day left", { count: left }, "{count} days left") },
    who: { kicker: signed ? t("Rented by") : t("Requested by"), title: brand, lines: [...(brand === holder.name ? [] : [holder.name]), `${fmtDate(from)} – ${fmtDate(T.end)}`, c.ref], ok: status === "active" ? t("Signed by both sides") : undefined },
    cert: one && { kicker: t("Certificate"), title: one.name, lines: [nameOf(CERT_KINDS, one.certificate!.kind)!, one.certificate!.number, ...(one.certificate!.until ? [t("Valid until {date}", { date: fmtDate(one.certificate!.until) })] : [])], ok: certExpired(one.certificate!) ? undefined : checked(one.certificate!.checked) },
    sections: [
      { title: t("Who is who"), rows: [
        { k: t("Owner of this shelf"), v: you(shop.ownerName || shop.name, side === "owner"), note: shop.name, is: "said" },
        claim(t("Shop's business registration"), shopReg, shop.checks?.registration, t("Said by the shop")),
        { k: t("Rents this shelf"), v: you(holder.name, side === "holder"), is: "said" },
        { k: t("Owner of the brand"), v: brand, note: t("Said by the maker"), is: "said" },
        said(t("Maker's business number"), reg, t("Said by the maker")),
        { k: t("Agreement"), v: c.ref, note: word, is: status === "active" || status === "expired" ? "ok" : status === "terminated" ? "bad" : "said" },
      ] },
      { title: t("Rent"), rows: [
        { k: t("Rent"), v: t("{amount} a month", { amount: eur(T.monthlyRent) }), is: "said" },
        ...(signed && rentInv.length ? [{ k: t("Rent paid"), v: t("{paid} of {all} payments", { paid: rentInv.filter((i) => i.paidAt).length, all: rentInv.length }), note: rentInv.some((i) => i.paidAt) ? t("Confirmed by the shop") : undefined, is: late ? "bad" as const : rentInv.some((i) => i.paidAt) ? "ok" as const : "none" as const }] : []),
        ...(signed && next && !c.terminatedAt ? [{ k: t("Next rent"), v: `${eur(next.total)} · ${fmtDate(next.dueDate)}`, note: late ? t("Late") : t("Including tax"), is: late ? "bad" as const : "said" as const }] : []),
        ...(dep ? [{ k: t("Deposit"), v: eur(dep.total), note: dep.returned ? t("Returned on {date}", { date: fmtDate(dep.returned.at) }) : dep.paidAt ? t("Held by the shop since {date}", { date: fmtDate(dep.paidAt) }) : t("Not paid yet"), is: dep.paidAt || dep.returned ? "ok" as const : "none" as const }] : []),
      ] },
      { title: t("Products and certificates"), rows: a?.products?.length ? a.products.map((p) => certificateFact(p.price ? `${p.name} · ${eur(p.price)}` : p.name, p.category, p.certificate)) : [said(t("Products"), undefined)] },
      { title: t("Looking after the shelf"), rows: [said(t("How often the maker brings stock"), a?.restock, t("Said by the maker")), ...(side === "owner" && shop.trust?.sells ? [{ k: t("Your shop also sells"), v: shop.trust.sells, note: t("Check that these products don't compete with yours."), is: "said" as const }] : []), ...(signed ? [hand("start"), hand("end")] : [])] },
      { title: t("Maker's record on InRaf"), rows: [
        { k: t("Signed rentals"), v: r?.rentals ? String(r.rentals) : t("None yet"), is: r?.rentals ? "ok" : "none" },
        ...(r?.due ? [{ k: t("Paid on time"), v: t("{paid} of {all} payments", { paid: r.onTime ?? 0, all: r.due }), is: r.onTime === r.due ? "ok" as const : "bad" as const }] : []),
        r?.reviews ? { k: t("Reviews from shops"), v: stars(r), note: t("Only after a real rental"), is: "ok" } : { k: t("Reviews from shops"), v: t("None yet"), is: "none" },
      ] },
    ],
    key: factKey(),
  };
}

/** The 3D space where a unit stands, if the 3D shop has one like it. */
export const spaceOfSlot = (place: VenueType, spots: ShopSpot[], slot: number) => groupsOf(place, spots, new Set()).find((g) => g.slots.includes(slot))?.space;

/** The rentals this viewer may see, on spaces that have no free unit left. A space with a free unit keeps showing what is for rent. */
export function rentalsIn3d(st: State, shop: Shop, place: VenueType, spots: ShopSpot[], held: Set<number>, side: "owner" | "holder" | "admin") {
  return groupsOf(place, spots, held).flatMap((g) => {
    if (!g.space || g.free.length) return [];
    const c = st.contracts.find((x) => x.shopId === shop.id && !x.terminatedAt && st.tokens.some((k) => k.id === x.tokenId && !k.released && g.slots.includes(k.slot)));
    const h = c && st.holders.find((x) => x.id === c.holderId);
    return c && h ? [{ space: g.space, facts: rentalFacts(st, c, shop, h, side, h.record ?? makerRecord(st, h.id)) }] : [];
  });
}

/** All facts for one shop's walk-in. `mine` are the contracts this viewer is a side of (or all, for InRaf). */
export function walkInInfo(a: { shop: Shop; place: VenueType; spots: ShopSpot[]; record?: TrustRecord; rentals?: { space: SpaceId; facts: SpaceFacts }[] }): WalkInInfo {
  const spaces: WalkInInfo["spaces"] = {};
  for (const g of groupsOf(a.place, a.spots, new Set())) if (g.space) spaces[g.space] = spotFacts(a.shop, g.spot);
  for (const r of a.rentals ?? []) spaces[r.space] = { ...r.facts, photo: r.facts.photo ?? spaces[r.space]?.photo };
  return { even: EVEN(), shop: shopFacts(a.shop, a.record), spaces };
}
