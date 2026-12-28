/**
 * What each person is allowed to see of the shared marketplace. Everyone sees approved stores, products on
 * sale and which shelves are taken; contracts, invoices, orders, money and notices are only sent to the
 * people involved; the audit log only to the InRaf team. Sample stores and sample makers (illustration only, see src/lib/samples.ts)
 * are sent to the InRaf team only: visitors and signed-in users never receive them.
 */
import type { State } from "../src/lib/types";
import { type Me, userIdOfHolder } from "./auth";
import { featureOn } from "../src/lib/features";
import { contractStatus } from "../src/lib/selectors";
import { isListed } from "../src/lib/units";
import { sampleIds } from "../src/lib/samples";

export function viewFor(s: State, me: Me | null, principal: string, saved: string[], frozen: Set<string> = new Set()): State {
  if (me?.isAdmin) return { ...s, saved };
  // Products of a frozen account stop showing to everyone else; the account itself sees no change.
  const frozenHolder = (holderId: string) => { const u = userIdOfHolder(holderId); return !!u && frozen.has(u); };
  const frozenShop = (shopId: string) => { const u = s.shops.find((x) => x.id === shopId)?.ownerUserId; return !!u && frozen.has(u); };
  const mine = new Set([principal, ...(me ? [`u:${me.id}`] : [])]);
  const myShops = new Set(s.shops.filter((x) => me && x.ownerUserId === me.id).map((x) => x.id));
  const myHolder = me?.holderId ?? "\u0000";
  const profilesOn = featureOn(s, "makerProfiles");
  const samples = sampleIds(s);
  const shops = s.shops
    // Sample stores (seed data that shows how InRaf works) are only shown to the InRaf team on the live site.
    .filter((x) => (isListed(x) && !x.seeded) || myShops.has(x.id))
    .map((x) => (myShops.has(x.id) ? x : { ...x, registration: "", statusNote: undefined, plan: undefined }));
  const visibleShops = new Set(shops.map((x) => x.id));
  const party = (shopId: string, holderId: string) => myShops.has(shopId) || holderId === myHolder;
  const contracts = s.contracts.filter((c) => party(c.shopId, c.holderId));
  const unsigned = new Set(s.contracts.filter((c) => contractStatus(c) === "awaiting").map((c) => c.id));
  const contractIds = new Set(contracts.map((c) => c.id));
  return {
    ...s,
    shops,
    // Other makers' brand profiles only while published and while the module is switched on.
    holders: s.holders.filter((h) => !samples.makers.has(h.id) || h.id === myHolder).map((h) => (h.id === myHolder ? h : { ...h, registration: "", profile: profilesOn && h.profile?.published && !frozenHolder(h.id) ? h.profile : undefined })),
    tokens: s.tokens
      .filter((t) => visibleShops.has(t.shopId))
      .map((t) => (party(t.shopId, t.holderId) ? t : { ...t, revenue: 0, sales: [], stockCost: undefined, pending: unsigned.has(t.contractId) })),
    contracts,
    invoices: s.invoices.filter((i) => contractIds.has(i.contractId)),
    listings: s.listings.filter((l) => visibleShops.has(l.shopId) && (party(l.shopId, l.holderId) || (l.status === "active" && !frozenHolder(l.holderId) && !frozenShop(l.shopId)))),
    // Stores and makers see their orders, but never which visitor or account placed them.
    orders: s.orders.filter((o) => party(o.shopId, o.holderId) || (o.buyerId && mine.has(o.buyerId)))
      .map((o) => (o.buyerId && mine.has(o.buyerId) ? o : { ...o, buyerId: undefined })),
    ledger: s.ledger.filter((e) => party(e.shopId, e.holderId)),
    notifications: s.notifications.filter((n) => n.userIds?.some((u) => mine.has(u))),
    requests: s.requests.filter((r) => me && r.userId === me.id),
    cases: s.cases.filter((c) => party(c.shopId, c.holderId)),
    deliveries: s.deliveries.filter((d) => party(d.shopId, d.holderId)),
    movements: s.movements.filter((m) => party(m.shopId, m.holderId)),
    // InRaf's service fee is between the maker and InRaf: the shop doesn't see it (beyond what the offer states).
    serviceFees: s.serviceFees.filter((f) => f.holderId === myHolder),
    // A shop's plan is between the shop and InRaf; the launch log is for the InRaf team.
    planInvoices: s.planInvoices.filter((f) => myShops.has(f.shopId)),
    launch: undefined,
    salesReports: s.salesReports.filter((r) => party(r.shopId, r.holderId)),
    audit: [],
    saved,
  };
}
