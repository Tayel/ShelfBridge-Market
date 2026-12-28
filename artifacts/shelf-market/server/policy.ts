/**
 * Who may do what, enforced on the server. The browser sends an action name and its arguments; here we check
 * the signed-in account against the data (who owns the store, who holds the shelf, who bought the order),
 * replace any identity the browser claims with the real one, run the same business rules the demo used
 * (src/lib/ops.ts), and address the resulting notices to the right accounts.
 */
import * as ops from "../src/lib/ops";
import type { Holder, Role, State } from "../src/lib/types";
import { HttpError } from "./db";
import { type Me, userIdOfHolder } from "./auth";
import { ONLINE_PAYMENTS } from "../src/lib/payments";
import * as billing from "../src/lib/billing";
import * as launch from "../src/lib/launch";
import { PLAN_IDS } from "../src/lib/plans";
import type { LaunchKind, PlanId } from "../src/lib/types";
import * as trust from "../src/lib/trust";
import type { HandoverPhase, ShopCheckKey } from "../src/lib/types";
import * as mkt from "../src/lib/marketplace";
import { walkinSwitch } from "../src/lib/walkin";
import { type FeatureKey, featureOn } from "../src/lib/features";

export interface Actor { me: Me | null; /** `u:<account>` when signed in, else `v:<visitor>` */ principal: string; /** accounts the MLRO has frozen */ frozen?: Set<string> }

const need = (cond: unknown, msg = "You can't do that with this account.") => { if (!cond) throw new HttpError(403, msg); };
const signedIn = (a: Actor): Me => { if (!a.me) throw new HttpError(401, "Sign in to continue.", "auth"); return a.me; };
const admin = (a: Actor) => need(signedIn(a).isAdmin, "Only the InRaf team can do that.");
const str = (v: unknown, what = "value") => { if (typeof v !== "string" || !v || v.length > 200) throw new HttpError(400, `Invalid ${what}.`); return v; };

const find = <T extends { id: string }>(list: T[], id: string, what: string) => list.find((x) => x.id === id) ?? (() => { throw new HttpError(404, `${what} not found.`); })();
const ownsShop = (s: State, shopId: string, me: Me | null) => !!me && find(s.shops, shopId, "Store").ownerUserId === me.id;
const canManageShop = (s: State, shopId: string, a: Actor) => need(a.me?.isAdmin || ownsShop(s, shopId, a.me));
const isHolder = (holderId: string, me: Me | null) => !!me && holderId === me.holderId;
/** The shop walk-in and what came with it (src/lib/walkin.ts): refused by the server too while it is switched off. */
const walkin = () => walkinSwitch(process.env.VITE_SHOP_WALKIN, process.env.VERCEL_ENV);
const withoutSpaces = (a: unknown): ops.ShopInput => { const { spaces: _s, style: _t, ...rest } = (a ?? {}) as ops.ShopInput; return rest; };
/** New modules are refused while switched off; the InRaf team can still use them to check them on the live site. */
const feature = (s: State, key: FeatureKey, a: Actor) => need(featureOn(s, key) || a.me?.isAdmin, "This isn't available yet.");

/** Every account gets one holder profile (the side that rents shelves), created the first time it's needed. */
export function ensureHolder(s: State, me: Me) {
  if (s.holders.some((h) => h.id === me.holderId)) return;
  const h: Holder = { id: me.holderId, name: me.name || me.email.split("@")[0], kind: "individual", country: "", registration: "—", verification: "not-started", seeded: false };
  s.holders.push(h);
}

/** Size limits on what the browser can send, so one request can't bloat the shared data. */
function checkSize(args: unknown[]) {
  const json = JSON.stringify(args);
  if (json.length > 3_000_000) throw new HttpError(413, "That's too much data in one go (photos are limited to about 3 MB in total).");
  const walk = (v: unknown): void => {
    if (typeof v === "string") { if (v.length > 600_000 || (!v.startsWith("data:image/") && v.length > 5000)) throw new HttpError(400, "A text field or photo is too long."); }
    else if (Array.isArray(v)) { if (v.length > 200) throw new HttpError(400, "Too many items."); v.forEach(walk); }
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(args);
}

/** The stores, holders and orders an action touched, used to address its notices. */
function context(s: State, values: unknown[]) {
  const shops = new Set<string>(), holders = new Set<string>(), orders = new Set<string>(), users = new Set<string>();
  const visit = (v: unknown) => {
    if (typeof v === "string") {
      const shop = s.shops.find((x) => x.id === v); if (shop) shops.add(shop.id);
      const ctr = s.contracts.find((x) => x.id === v); if (ctr) { shops.add(ctr.shopId); holders.add(ctr.holderId); }
      const inv = s.invoices.find((x) => x.id === v); const ic = inv && s.contracts.find((x) => x.id === inv.contractId);
      if (ic) { shops.add(ic.shopId); holders.add(ic.holderId); }
      const tok = s.tokens.find((x) => x.id === v); if (tok) { shops.add(tok.shopId); holders.add(tok.holderId); }
      const lst = s.listings.find((x) => x.id === v); if (lst) { shops.add(lst.shopId); holders.add(lst.holderId); }
      const ord = s.orders.find((x) => x.id === v); if (ord) { shops.add(ord.shopId); holders.add(ord.holderId); orders.add(ord.id); }
      const app = s.requests.find((x) => x.id === v); if (app?.userId) users.add(app.userId);
      const cs = s.cases.find((x) => x.id === v); if (cs) { shops.add(cs.shopId); holders.add(cs.holderId); }
      const dl = s.deliveries.find((x) => x.id === v); if (dl) { shops.add(dl.shopId); holders.add(dl.holderId); }
      // A service fee concerns only the maker and InRaf, so its notices never go to the shop.
      const fee = s.serviceFees.find((x) => x.id === v); if (fee) holders.add(fee.holderId);
      // A plan concerns only the shop and InRaf.
      const pln = s.planInvoices.find((x) => x.id === v); if (pln) shops.add(pln.shopId);
      const rep = s.salesReports.find((x) => x.id === v); if (rep) { shops.add(rep.shopId); holders.add(rep.holderId); }
    } else if (v && typeof v === "object") Object.values(v).forEach(visit);
  };
  values.forEach(visit);
  return { shops, holders, orders, users };
}

function address(s: State, before: Set<string>, touched: unknown[], actor: Actor, actionName: string) {
  const ctx = context(s, touched);
  const suspended = actionName === "setShopStatus";
  if (suspended) s.tokens.forEach((t) => { if (ctx.shops.has(t.shopId) && !t.released) ctx.holders.add(t.holderId); });
  const recipients = (role: Role): string[] | undefined => {
    if (role === "admin") return undefined; // every admin
    if (role === "owner") return [...new Set([...[...ctx.shops].map((id) => s.shops.find((x) => x.id === id)?.ownerUserId), ...ctx.users])].filter(Boolean).map((u) => `u:${u}`);
    if (role === "holder") return [...ctx.holders].map(userIdOfHolder).filter(Boolean).map((u) => `u:${u}`);
    return [...ctx.orders].map((id) => s.orders.find((o) => o.id === id)?.buyerId).filter((b): b is string => !!b);
  };
  s.notifications.forEach((n) => { if (!before.has(n.id) && !n.userIds) n.userIds = recipients(n.role); });
  // Record which account did it next to the role label the rules wrote.
  const who = actor.me ? actor.me.email : "visitor";
  s.audit.forEach((e) => { if (!before.has(e.id) && !e.actor.includes("·")) e.actor = `${e.actor} · ${who}`; });
}

/** Apply one action for this actor. Returns the new item's id when the action creates one. */
export function applyAction(s: State, name: string, rawArgs: unknown, actor: Actor): string | undefined {
  if (!Array.isArray(rawArgs)) throw new HttpError(400, "Invalid request.");
  const args = rawArgs as unknown[];
  checkSize(args);
  const before = new Set([...s.notifications.map((n) => n.id), ...s.audit.map((e) => e.id)]);
  const a0 = args[0];
  let id: string | undefined;
  const me = actor.me;
  const run = (fn: () => string | void) => { const r = fn(); if (typeof r === "string") id = r; };

  switch (name) {
    // ---------- stores ----------
    case "createShop": {
      const m = signedIn(actor);
      run(() => ops.createShop(s, walkin() ? (a0 as ops.ShopInput) : withoutSpaces(a0)));
      const shop = find(s.shops, id!, "Store");
      shop.ownerUserId = m.id;
      // A real store carries its owner's real name and no made-up registration: the owner adds it in shop settings.
      shop.ownerName = m.name || m.email.split("@")[0];
      shop.registration = "";
      break;
    }
    case "submitOwnerRequest": {
      const m = signedIn(actor);
      const inp = a0 as ops.OwnerRequestInput;
      run(() => ops.submitOwnerRequest(s, inp?.shop && !walkin() ? { ...inp, shop: withoutSpaces(inp.shop) } : inp));
      const r = find(s.requests, id!, "Application");
      r.userId = m.id;
      if (r.shopId) {
        const shop = find(s.shops, r.shopId, "Store");
        shop.ownerUserId = m.id; shop.registration = "";
        // Without a name on the account, the contact person they typed, never a piece of their email address.
        shop.ownerName = m.name || r.business.contact.trim().slice(0, 120) || m.email.split("@")[0];
      }
      break;
    }
    case "decideOwnerRequest": admin(actor); run(() => ops.decideOwnerRequest(s, str(a0, "application"), args[1] as "in-review" | "accepted" | "declined", String(args[2] ?? ""))); break;
    case "updateShop": canManageShop(s, str(a0, "store"), actor); run(() => ops.updateShop(s, a0 as string, args[1] as Parameters<typeof ops.updateShop>[2])); break;
    case "updateSpaces": case "closeShop": case "reopenShop": {
      need(walkin(), "This isn't available yet.");
      need(ownsShop(s, str(a0, "store"), signedIn(actor)), "Only the store owner can change its spaces.");
      if (name === "updateSpaces") run(() => ops.updateSpaces(s, a0 as string, (args[1] ?? {}) as Parameters<typeof ops.updateSpaces>[2]));
      else run(() => (name === "closeShop" ? ops.closeShop : ops.reopenShop)(s, a0 as string));
      break;
    }
    case "updateShopTrust": case "setSpotFacts": {
      need(ownsShop(s, str(a0, "store"), signedIn(actor)), "Only the store owner can change this.");
      if (name === "updateShopTrust") run(() => trust.updateShopTrust(s, a0 as string, (args[1] ?? {}) as object));
      else run(() => trust.setSpotFacts(s, a0 as string, str(args[1], "space"), (args[2] ?? {}) as object));
      break;
    }
    // InRaf's own checks: never by the people they are about.
    case "setShopCheck": admin(actor); run(() => trust.setShopCheck(s, str(a0, "store"), args[1] as ShopCheckKey, args[2] === true, me!.name || me!.email)); break;
    case "setCertificateCheck": admin(actor); run(() => trust.setCertificateCheck(s, str(a0, "contract"), Number(args[1]), args[2] === true, me!.name || me!.email)); break;
    case "recordHandover": case "answerHandover": case "addReview": {
      const m = signedIn(actor), c = find(s.contracts, str(a0, "contract"), "Contract");
      const by = ownsShop(s, c.shopId, m) ? "owner" : isHolder(c.holderId, m) ? "holder" : (() => { throw new HttpError(403, "You aren't a party to this contract."); })();
      if (name === "recordHandover") run(() => trust.recordHandover(s, c.id, args[1] as HandoverPhase, by, (args[2] ?? {}) as object));
      else if (name === "answerHandover") run(() => trust.answerHandover(s, c.id, args[1] as HandoverPhase, by, args[2] === true, args[3]));
      else run(() => trust.addReview(s, c.id, by, (args[1] ?? {}) as object));
      break;
    }
    case "deleteShop": canManageShop(s, str(a0, "store"), actor); run(() => ops.deleteShop(s, a0 as string)); break;
    case "setShopStatus": {
      admin(actor);
      const shop = find(s.shops, str(a0, "store"), "Store");
      if (args[1] === "approved" && !shop.seeded && !shop.registration.trim()) throw new ops.DemoError("Ask the owner to add the business registration number in shop settings before approving.");
      run(() => ops.setShopStatus(s, shop.id, args[1] as "approved" | "suspended" | "pending", String(args[2] ?? "")));
      break;
    }
    case "reportShop": signedIn(actor); run(() => ops.reportShop(s, str(a0, "store"), String(args[1] ?? ""))); break;

    // ---------- contracts ----------
    case "requestContract": {
      const m = signedIn(actor);
      const a = (a0 ?? {}) as Parameters<typeof ops.requestContract>[1];
      const shop = find(s.shops, str(a.shopId, "store"), "Store");
      need(!shop.seeded, "This is a sample store to show how InRaf works. Pick a real store to rent a shelf.");
      need(shop.ownerUserId !== m.id, "You can't rent a shelf in your own store.");
      ensureHolder(s, m);
      run(() => ops.requestContract(s, { ...a, holderId: m.holderId }));
      break;
    }
    case "counterOffer": {
      const m = signedIn(actor);
      const c = find(s.contracts, str(a0, "contract"), "Contract");
      const by = args[1];
      if (by === "owner") need(ownsShop(s, c.shopId, m), "Only the store owner can make an offer for the store.");
      else if (by === "holder") need(isHolder(c.holderId, m), "Only the renter can make an offer as the renter.");
      else throw new HttpError(400, "Invalid party.");
      run(() => ops.counterOffer(s, c.id, by, (args[2] ?? {}) as Parameters<typeof ops.counterOffer>[3]));
      break;
    }
    case "approveContract": admin(actor); run(() => ops.approveContract(s, str(a0, "contract"), me!.name || me!.email)); break;
    case "rejectVersion": admin(actor); run(() => ops.rejectVersion(s, str(a0, "contract"), String(args[1] ?? ""))); break;
    case "sign": {
      const m = signedIn(actor);
      const c = find(s.contracts, str(a0, "contract"), "Contract");
      const party = args[1];
      if (party === "owner") need(ownsShop(s, c.shopId, m), "Only the store owner can sign as the store.");
      else if (party === "holder") need(isHolder(c.holderId, m), "Only the shelf holder can sign as the holder.");
      else throw new HttpError(400, "Invalid party.");
      const o = (args[4] ?? {}) as { validDays?: unknown; fingerprint?: unknown };
      const opts = { validDays: typeof o.validDays === "number" ? o.validDays : undefined, fingerprint: typeof o.fingerprint === "string" ? o.fingerprint.slice(0, 40) : undefined };
      run(() => ops.signContract(s, c.id, party, String(args[2] ?? ""), "ui", opts)); // simulated signatures aren't allowed live
      break;
    }
    case "newVersion":
    case "terminate": {
      const m = signedIn(actor);
      const c = find(s.contracts, str(a0, "contract"), "Contract");
      const role: Role = ownsShop(s, c.shopId, m) ? "owner" : isHolder(c.holderId, m) ? "holder" : m.isAdmin ? "admin" : (() => { throw new HttpError(403, "You aren't a party to this contract."); })();
      if (name === "newVersion") run(() => ops.newVersion(s, c.id, args[1] as "renewal" | "amendment", args[2] as { months: number; monthlyRent: number; note: string }, role));
      else run(() => ops.terminateContract(s, c.id, String(args[1] ?? ""), role));
      break;
    }
    case "payInvoice": {
      if (!ONLINE_PAYMENTS) throw new ops.DemoError("Rent is paid directly to the store owner. Use “I've paid” to tell them, and they confirm it here.");
      const inv = find(s.invoices, str(a0, "invoice"), "Invoice");
      const c = find(s.contracts, inv.contractId, "Contract");
      need(isHolder(c.holderId, signedIn(actor)), "Only the shelf holder pays this invoice.");
      run(() => ops.payInvoice(s, inv.id));
      break;
    }
    case "reportInvoicePaid": case "confirmInvoicePaid": case "returnDeposit": {
      const m = signedIn(actor);
      const inv = find(s.invoices, str(a0, "invoice"), "Invoice");
      const c = find(s.contracts, inv.contractId, "Contract");
      const a = (args[1] ?? {}) as Record<string, unknown>;
      if (name === "reportInvoicePaid") { need(isHolder(c.holderId, m), "Only the renter can report paying this invoice."); run(() => ops.reportInvoicePaid(s, inv.id, a as Parameters<typeof ops.reportInvoicePaid>[2])); }
      else { need(ownsShop(s, c.shopId, m), "Only the store owner, who receives the money, can confirm this."); if (name === "confirmInvoicePaid") run(() => ops.confirmInvoicePaid(s, inv.id, a as Parameters<typeof ops.confirmInvoicePaid>[2])); else run(() => ops.returnDeposit(s, inv.id, a as Parameters<typeof ops.returnDeposit>[2])); }
      break;
    }
    // ---------- InRaf's service fee ----------
    case "setPricing": {
      const m = signedIn(actor); admin(actor);
      const a = (a0 ?? {}) as { feePct?: unknown; minMonthly?: unknown; firstContractFree?: unknown; planPrices?: Record<string, unknown> };
      const planPrices = a.planPrices ? Object.fromEntries(PLAN_IDS.filter((k) => a.planPrices![k] !== undefined).map((k) => [k, Number(a.planPrices![k])])) : undefined;
      run(() => ops.setPricing(s, { feePct: Number(a.feePct), minMonthly: Number(a.minMonthly), firstContractFree: a.firstContractFree === true, planPrices }, m.email));
      break;
    }
    case "reportServiceFeePaid": {
      const f = find(s.serviceFees, str(a0, "fee"), "Service fee");
      need(isHolder(f.holderId, signedIn(actor)), "Only the maker who owes this fee can report paying it.");
      run(() => ops.reportServiceFeePaid(s, f.id, (args[1] ?? {}) as Parameters<typeof ops.reportServiceFeePaid>[2]));
      break;
    }
    case "confirmServiceFeePaid": admin(actor); run(() => ops.confirmServiceFeePaid(s, str(a0, "fee"), (args[1] ?? {}) as { method?: string; reference?: string })); break;
    case "setFeature": {
      const m = signedIn(actor); admin(actor);
      run(() => ops.setFeature(s, str(a0, "feature"), args[1] === true, m.email));
      break;
    }
    case "waiveServiceFee": admin(actor); run(() => ops.waiveServiceFee(s, str(a0, "fee"), String(args[1] ?? ""))); break;

    // ---------- shop plans ----------
    case "setShopPlan": {
      const m = signedIn(actor); const shop = find(s.shops, str(a0, "store"), "Store");
      need(ownsShop(s, shop.id, m), "Only the store owner chooses its plan.");
      run(() => billing.setShopPlan(s, shop.id, args[1] as PlanId));
      break;
    }
    case "reportPlanPaid": {
      const f = find(s.planInvoices, str(a0, "invoice"), "Plan invoice");
      need(ownsShop(s, f.shopId, signedIn(actor)), "Only the store owner who owes this can report paying it.");
      run(() => billing.reportPlanPaid(s, f.id, (args[1] ?? {}) as Parameters<typeof billing.reportPlanPaid>[2]));
      break;
    }
    case "confirmPlanPaid": admin(actor); run(() => billing.confirmPlanPaid(s, str(a0, "invoice"), (args[1] ?? {}) as { method?: string; reference?: string })); break;
    case "waivePlanInvoice": admin(actor); run(() => billing.waivePlanInvoice(s, str(a0, "invoice"), String(args[1] ?? ""))); break;
    case "billShopPlans": admin(actor); billing.billShopPlans(s); break;
    case "addLaunchEntry": {
      const m = signedIn(actor); admin(actor);
      run(() => launch.addLaunchEntry(s, (a0 ?? {}) as { kind: LaunchKind; date: string; value?: number; note?: string }, m.email));
      break;
    }
    case "removeLaunchEntry": admin(actor); run(() => launch.removeLaunchEntry(s, str(a0, "entry"))); break;

    // ---------- Stage 2 modules (each refused while its switch is off, except for the InRaf team) ----------
    case "setMakerProfile": {
      const m = signedIn(actor); feature(s, "makerProfiles", actor);
      ensureHolder(s, m);
      run(() => mkt.setMakerProfile(s, m.holderId, (a0 ?? {}) as mkt.MakerProfileInput, args[1] === true, args[2] === true));
      break;
    }
    case "setShopPin": {
      feature(s, "map", actor);
      canManageShop(s, str(a0, "store"), actor);
      const lat = args[1] === null ? null : Number(args[1]), lng = args[2] === null ? null : Number(args[2]);
      run(() => mkt.setShopPin(s, a0 as string, lat, lng));
      break;
    }
    case "submitSalesReport": {
      feature(s, "salesReporting", actor);
      const t = find(s.tokens, str(a0, "shelf"), "Shelf");
      need(ownsShop(s, t.shopId, me), "Only the shop can report its sales.");
      run(() => mkt.submitSalesReport(s, t.id, str(args[1], "month"), (Array.isArray(args[2]) ? args[2] : []) as { listingId: string; units: number; revenue: number }[], String(args[3] ?? ""), me!.name || me!.email));
      break;
    }
    case "decideSalesReport": {
      feature(s, "salesReporting", actor);
      const r = find(s.salesReports, str(a0, "report"), "Report");
      need(isHolder(r.holderId, me), "Only the maker on this shelf can confirm its sales report.");
      run(() => mkt.decideSalesReport(s, r.id, args[1] === true, String(args[2] ?? "")));
      break;
    }

    case "setShelfSuspended": {
      const t = find(s.tokens, str(a0, "shelf"), "Shelf");
      canManageShop(s, t.shopId, actor);
      run(() => ops.setShelfSuspended(s, t.id, !!args[1], String(args[2] ?? ""), me?.isAdmin && !ownsShop(s, t.shopId, me) ? "admin" : "owner"));
      break;
    }

    // ---------- products ----------
    case "createListing": {
      const t = find(s.tokens, str(a0, "shelf"), "Shelf");
      need(isHolder(t.holderId, signedIn(actor)), "Only the shelf holder can add products here.");
      run(() => ops.createListing(s, t.id, args[1] as ops.ListingInput));
      break;
    }
    case "updateListing": case "activateListing": case "deactivateListing": case "removeListing": case "restockListing": {
      const l = find(s.listings, str(a0, "product"), "Product");
      need(isHolder(l.holderId, signedIn(actor)), "Only the shelf holder can change this product.");
      if (name === "updateListing") run(() => ops.updateListing(s, l.id, args[1] as ops.ListingInput));
      if (name === "activateListing") run(() => ops.activateListing(s, l.id));
      if (name === "deactivateListing") run(() => ops.deactivateListing(s, l.id));
      if (name === "removeListing") run(() => ops.removeListing(s, l.id));
      if (name === "restockListing") run(() => ops.restockListing(s, l.id, Number(args[1])));
      break;
    }
    case "decideListing": {
      const l = find(s.listings, str(a0, "product"), "Product");
      canManageShop(s, l.shopId, actor);
      run(() => ops.decideListing(s, l.id, !!args[1], String(args[2] ?? "")));
      break;
    }

    // ---------- remote store operations ----------
    case "openCase": {
      const a = (a0 ?? {}) as Parameters<typeof ops.openCase>[1];
      const t = find(s.tokens, str(a.tokenId, "shelf"), "Shelf");
      need(isHolder(t.holderId, signedIn(actor)), "Only the maker renting this shelf can send requests about it.");
      run(() => ops.openCase(s, a));
      break;
    }
    case "caseAction": {
      // The role comes from the account, never from what the browser says.
      const m = signedIn(actor);
      const c = find(s.cases, str(a0, "request"), "Request");
      const role = isHolder(c.holderId, m) ? "holder" : ownsShop(s, c.shopId, m) ? "owner" : m.isAdmin ? "admin" : null;
      need(role, "This request isn't yours.");
      run(() => ops.caseAction(s, c.id, role!, m.name || m.email, str(args[1], "action"), (args[2] ?? {}) as Parameters<typeof ops.caseAction>[5]));
      break;
    }
    case "applyCount": {
      const c = find(s.cases, str(a0, "request"), "Request");
      need(isHolder(c.holderId, signedIn(actor)), "Only the maker can apply a count to their stock.");
      run(() => ops.applyCount(s, c.id, String(args[1] ?? "")));
      break;
    }
    case "recordDelivery": {
      const a = (a0 ?? {}) as Parameters<typeof ops.recordDelivery>[1];
      const t = find(s.tokens, str(a.tokenId, "shelf"), "Shelf");
      need(isHolder(t.holderId, signedIn(actor)), "Only the maker renting this shelf can register deliveries.");
      run(() => ops.recordDelivery(s, a));
      break;
    }
    case "cancelDelivery": {
      const d = find(s.deliveries, str(a0, "delivery"), "Delivery");
      need(isHolder(d.holderId, signedIn(actor)), "Only the maker can cancel their delivery.");
      run(() => ops.cancelDelivery(s, d.id));
      break;
    }
    case "receiveDelivery": {
      const d = find(s.deliveries, str(a0, "delivery"), "Delivery");
      need(ownsShop(s, d.shopId, signedIn(actor)), "Only the store owner can confirm what arrived.");
      run(() => ops.receiveDelivery(s, d.id, (args[1] ?? {}) as Parameters<typeof ops.receiveDelivery>[2]));
      break;
    }

    // ---------- shopping (payments are simulated) ----------
    case "recordTillSale": {
      const l = find(s.listings, str(a0, "product"), "Product");
      need(ownsShop(s, l.shopId, signedIn(actor)), "Only the store selling it can record a till sale.");
      const hu = userIdOfHolder(l.holderId);
      if (hu && actor.frozen?.has(hu)) throw new ops.DemoError("This product isn't available right now.");
      run(() => ops.recordTillSale(s, l.id, Number(args[1])));
      break;
    }
    case "recordTillRefund": {
      const o = find(s.orders, str(a0, "order"), "Order");
      need(ownsShop(s, o.shopId, signedIn(actor)), "Only the store that made the sale can refund it.");
      run(() => ops.recordTillRefund(s, o.id, !!args[1], String(args[2] ?? "")));
      break;
    }
    case "settleWithMaker": {
      const m = signedIn(actor);
      const t = find(s.tokens, str(a0, "shelf"), "Shelf");
      need(ownsShop(s, t.shopId, m), "Only the store owner records paying the maker.");
      const a = (args[1] ?? {}) as { method?: string; reference?: string };
      run(() => { ops.settleWithMaker(s, t.id, { method: String(a.method ?? ""), reference: a.reference, by: m.name || m.email }); });
      break;
    }
    case "authorize": {
      if (!ONLINE_PAYMENTS) throw new ops.DemoError("Online checkout isn't open yet. Pay for this product at the store's till.");
      const l = find(s.listings, str(a0, "product"), "Product");
      const holderUser = userIdOfHolder(l.holderId), ownerUser = s.shops.find((x) => x.id === l.shopId)?.ownerUserId;
      if ((holderUser && actor.frozen?.has(holderUser)) || (ownerUser && actor.frozen?.has(ownerUser))) throw new ops.DemoError("This product isn't available right now.");
      run(() => ops.authorize(s, str(a0, "product"), Number(args[1]), !!args[2]));
      find(s.orders, id!, "Order").buyerId = actor.principal;
      break;
    }
    case "capture": case "cancelAuthorization": case "requestRefund": {
      const o = find(s.orders, str(a0, "order"), "Order");
      need(o.buyerId === actor.principal || me?.isAdmin, "That order belongs to someone else.");
      if (name === "capture") run(() => ops.capture(s, o.id));
      if (name === "cancelAuthorization") run(() => ops.cancelAuthorization(s, o.id));
      if (name === "requestRefund") run(() => ops.requestRefund(s, o.id, String(args[1] ?? "")));
      break;
    }
    case "decideRefund": admin(actor); run(() => ops.decideRefund(s, str(a0, "order"), !!args[1], !!args[2], String(args[3] ?? ""))); break;
    case "requestPayout": {
      const m = signedIn(actor);
      const o = find(s.orders, str(a0, "order"), "Order");
      const role: Role = isHolder(o.holderId, m) ? "holder" : m.isAdmin ? "admin" : (() => { throw new HttpError(403, "Only the shelf holder can request this payout."); })();
      run(() => ops.requestPayout(s, o.id, role));
      break;
    }
    case "confirmPayout": {
      admin(actor);
      const o = find(s.orders, str(a0, "order"), "Order");
      const u = userIdOfHolder(o.holderId);
      if (args[1] && u && actor.frozen?.has(u)) throw new ops.DemoError("Payout held: this maker's account is frozen for compliance. Lift the freeze first.");
      run(() => ops.confirmPayout(s, o.id, !!args[1]));
      break;
    }

    // ---------- per-account ----------
    case "markRead": {
      const m = signedIn(actor);
      const role = a0 as Role; const only = args[1] as string | undefined;
      const mine = new Set([`u:${m.id}`, actor.principal]);
      s.notifications.forEach((n) => {
        if (n.role !== role || (only && n.id !== only)) return;
        const forMe = n.userIds ? n.userIds.some((u) => mine.has(u)) : n.role === "admin" && m.isAdmin;
        if (forMe) n.read = true;
      });
      break;
    }
    default:
      throw new HttpError(400, `Unknown action "${name}".`);
  }
  address(s, before, [...args, id], actor, name);
  return id;
}
