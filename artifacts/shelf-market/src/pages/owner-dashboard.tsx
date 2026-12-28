import { allSlots, spotInfo, unitAt } from "@/lib/units";
import { rentOf } from "@/lib/ops";
import { placeOf } from "@/lib/opportunities";
import { useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { AlertTriangle, ArrowRight, BarChart3, Check, Download, Lock, Pencil, Store as StoreIcon, Trash2, X } from "lucide-react";
import { Shell, PageTitle, PrimaryButton } from "@/components/shell";
import { ShelfArt } from "@/components/shelf-art";
import { IsoFloor } from "@/components/iso-floor";
import { Card, Empty, ErrorNote, Pill, ProductImage, SmallButton, Stat, Tabs, toneFor } from "@/components/kit";
import { msg, t, tj, tm } from "@/i18n";
import { OwnerSalesReports } from "@/components/sales-reports";
import { categoryLabel, countryName } from "@/lib/data";
import { isMine, useSession, useStore, eur } from "@/lib/store";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import { holderOf } from "@/lib/ops";
import { CaseCard, DeliveryCard } from "@/components/store-ops";
import { PlanInvoices, PlanPanel } from "@/components/plan-billing";
import { ConfirmPaid, InvoiceNote, MakerSettlements, OFFLINE, ReturnDeposit, TillRefund, TillSale } from "@/components/money-offline";
import { offerExpired, offerNeeded, caseIsOpen } from "@/lib/ops";
import { awaitingVersion, contractStatus, executedVersion, expiresSoon, invoiceStatus, isExpired, isLowStock, lateFeeFor, shelfLabel, shopShareMoney, slotsOf } from "@/lib/selectors";
import { daysUntil, downloadBlob, fmtDate, round2, toCsv, today } from "@/lib/util";
import type { Contract, Order, Shop, State } from "@/lib/types";

/**
 * The store owner's command centre. Everything here is derived from the marketplace records the owner is allowed to
 * see (their stores, the contracts, invoices, products and orders at those stores); nothing is estimated or made up.
 * Each figure links to the list behind it, and owner actions (approve products, sign, suspend a shelf, edit the
 * store) are one click away.
 */
type Tab = "overview" | "requests" | "products" | "orders" | "renters" | "shelves" | "money" | "analytics" | "stores";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: msg("Overview") }, { id: "requests", label: msg("Store requests") }, { id: "products", label: msg("Products & stock") }, { id: "orders", label: msg("Orders & sales") },
  { id: "renters", label: msg("Renters & shoppers") }, { id: "shelves", label: msg("Shelves") }, { id: "money", label: msg("Money & plan") },
  { id: "analytics", label: msg("Analytics") }, { id: "stores", label: msg("Store & settings") },
];
const LEGACY_TABS: Record<string, Tab> = { todo: "overview", rent: "money" };

const paid = (o: Order) => o.payment === "captured";
const when = (o: Order) => (o.capturedAt ?? o.createdAt).slice(0, 10);
/** A status word from the records, translated, keeping the colour of the English word. */
const StatusPill = ({ s }: { s: string }) => <Pill tone={toneFor(s)}>{t(s)}</Pill>;
/** What a shop applied to offer, as people read it. */
const OFFER_LABEL: Record<string, string> = { rent: msg("Space"), sell: msg("Products"), surplus: msg("Surplus stock") };

export default function OwnerDashboard() {
  const session = useSession();
  if (session.live && !session.me) return <SignInFirst />;
  return <Portal />;
}

function SignInFirst() {
  const [, go] = useLocation();
  return (
    <Shell title={t("Owner portal")} back="/">
      <div className="mx-auto mt-10 max-w-lg rounded-[2rem] border border-border p-8 text-center" data-testid="owner-portal-signin">
        <Lock className="mx-auto h-8 w-8 text-primary" />
        <h1 className="font-display mt-3 text-3xl font-bold">{t("Sign in to see your shop")}</h1>
        <p className="mt-2 text-muted-foreground">{t("Your stores, shelves, renters, sales and rent are private to your account. Sign in with your email: no password.")}</p>
        <PrimaryButton className="mt-6 w-full" onClick={() => go(`/signin?next=${encodeURIComponent("/owner-dashboard")}`)} data-testid="button-portal-signin">{t("Sign in")} <ArrowRight className="h-4 w-4" /></PrimaryButton>
        <p className="mt-4 text-sm text-muted-foreground">{tj("New to InRaf? {link}", { link: <Link href="/start?as=owner" className="text-primary underline">{t("List your shop")}</Link> })}</p>
      </div>
    </Shell>
  );
}

function Portal() {
  const st = useStore();
  const session = useSession();
  const [, go] = useLocation();
  const search = useSearch();
  const q = new URLSearchParams(search).get("tab") ?? "overview";
  const [tab, setTab] = useState<Tab>((LEGACY_TABS[q] ?? (TABS.some((t) => t.id === q) ? q : "overview")) as Tab);
  const own = st.shops.filter((s) => isMine(s, session));
  const [samples, setSamples] = useState(own.length === 0 && !session.live);
  const [only, setOnly] = useState<string>("all");
  const { act, error, pending } = useAct();

  const allShops = st.shops.filter((s) => isMine(s, session) || (s.seeded && samples));
  const shops = only === "all" ? allShops : allShops.filter((s) => s.id === only);
  const d = useDerived(st, shops);

  if (allShops.length === 0) {
    return (
      <Shell title={t("Owner portal")} back="/">
        <PageTitle title={t("My shop")} sub={t("Your stores, the shelves you rent out, and requests waiting for you.")} />
        {st.requests.length > 0 && <div className="mx-auto mt-6 max-w-3xl"><Applications st={st} /></div>}
        <div className="mt-10 flex flex-col items-center text-center" data-testid="empty-listings">
          <ShelfArt tiers={3} hue={150} fill={[null, null, null]} className="w-48" />
          <p className="mt-4 text-muted-foreground">{st.requests.length ? t("Your application is with InRaf. Stores you list appear here.") : t("No store yet.")}</p>
          <PrimaryButton className="mt-6" onClick={() => go("/start?as=owner")} data-testid="button-list-shop">{t("List your shop")}</PrimaryButton>
          {!session.live && <label className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={samples} onChange={(e) => setSamples(e.target.checked)} data-testid="checkbox-samples" />{t("Show sample stores")}</label>}
        </div>
      </Shell>
    );
  }

  const counts: Partial<Record<Tab, number>> = { requests: d.openCases.length + d.expectedDeliveries.length, overview: d.actions.length, products: d.pendingProducts.length, money: d.overdue.length };
  return (
    <Shell title={t("Owner portal")} back="/" wide>
      <PageTitle title={t("My shop")} sub={session.live ? t("Your stores, shelves, renters, sales and rent, from the records on InRaf.") : t("Store-owner view. Sample stores use simulated owners.")}>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {allShops.length > 1 && (
            <select value={only} onChange={(e) => setOnly(e.target.value)} className="rounded-full border border-border bg-background px-4 py-2 text-sm" data-testid="select-store" aria-label={t("Store")}>
              <option value="all">{t("All my stores ({count})", { count: allShops.length })}</option>
              {allShops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {!session.live && <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={samples} onChange={(e) => setSamples(e.target.checked)} data-testid="checkbox-samples" />{t("Include sample stores")}</label>}
        </div>
        <div className="max-w-full overflow-x-auto"><Tabs value={tab} onChange={(v) => setTab(v as Tab)} options={TABS.map((x) => ({ ...x, label: t(x.label), count: counts[x.id] || undefined }))} /></div>
      </PageTitle>
      <div className="mx-auto mt-6 max-w-6xl"><ErrorNote error={error && tm(error)} /></div>

      <div className="mx-auto mt-4 max-w-6xl" data-testid={`owner-tab-${tab}`}>
        {tab === "overview" && <Overview st={st} d={d} setTab={setTab} />}
        {tab === "requests" && <Requests st={st} d={d} act={act} pending={pending} name={session.me?.name || session.me?.email || t("Store owner")} />}
        {tab === "products" && <Products st={st} d={d} act={act} pending={pending} />}
        {tab === "orders" && <Orders st={st} d={d} act={act} pending={pending} />}
        {tab === "orders" && <div className="mt-5"><OwnerSalesReports st={st} shops={shops.filter((s) => isMine(s, session))} /></div>}
        {tab === "renters" && <Renters st={st} d={d} />}
        {tab === "shelves" && <Shelves st={st} d={d} act={act} pending={pending} />}
        {tab === "money" && <Money st={st} d={d} act={act} pending={pending} />}
        {tab === "analytics" && <Analytics d={d} />}
        {tab === "stores" && <Stores st={st} d={d} act={act} session={session} />}
      </div>
    </Shell>
  );
}

// ---------- everything the views need, from the records ----------
type Act = ReturnType<typeof useAct>["act"];
function useDerived(st: State, shops: Shop[]) {
  return useMemo(() => {
    const ids = new Set(shops.map((s) => s.id));
    const shopOf = (id: string) => shops.find((s) => s.id === id);
    const contracts = st.contracts.filter((c) => ids.has(c.shopId));
    const awaiting = contracts.filter((c) => { const v = awaitingVersion(c); return v && !c.terminatedAt && (offerNeeded(v)); });
    const active = contracts.filter((c) => contractStatus(c) === "active");
    const renewals = active.filter((c) => daysUntil(executedVersion(c)!.snapshot.terms.end) <= 30);
    const tokens = st.tokens.filter((x) => ids.has(x.shopId) && !x.released);
    const totalShelves = shops.reduce((a, s) => a + slotsOf(s), 0);
    const listings = st.listings.filter((l) => ids.has(l.shopId) && l.status !== "removed");
    const pendingProducts = listings.filter((l) => l.status === "pending");
    const onSale = listings.filter((l) => l.status === "active");
    const expiredOnShelf = onSale.filter((l) => isExpired(l) && l.available > 0);
    const lowStock = listings.filter(isLowStock);
    const orders = st.orders.filter((o) => ids.has(o.shopId)).slice().sort((a, b) => (b.capturedAt ?? b.createdAt).localeCompare(a.capturedAt ?? a.createdAt));
    const captured = orders.filter(paid);
    const refundRequests = orders.filter((o) => o.refund?.status === "requested");
    const invoices = st.invoices.filter((i) => contracts.some((c) => c.id === i.contractId) && invoiceStatus(i) !== "void");
    const overdue = invoices.filter((i) => invoiceStatus(i) === "overdue");
    // "due" covers the whole schedule; split what is payable now from what falls due later in the term.
    const dueNow = round2(invoices.filter((i) => invoiceStatus(i) === "due" && i.dueDate <= today()).reduce((a, i) => a + i.total, 0));
    const upcoming = round2(invoices.filter((i) => invoiceStatus(i) === "due" && i.dueDate > today()).reduce((a, i) => a + i.total, 0));
    const sumInv = (k: string) => round2(invoices.filter((i) => invoiceStatus(i) === k).reduce((a, i) => a + i.total + (k === "paid" ? i.lateFee ?? 0 : k === "overdue" ? lateFeeFor(st, i) : 0), 0));
    const share = shopShareMoney(st, [...ids]);
    const d30 = new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10);
    const last30 = captured.filter((o) => when(o) >= d30);

    const cases = st.cases.filter((c) => ids.has(c.shopId)).slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const openCases = cases.filter((c) => caseIsOpen(c) && c.status !== "awaiting-verification");
    const deliveries = st.deliveries.filter((x) => ids.has(x.shopId)).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const expectedDeliveries = deliveries.filter((x) => x.status === "expected");
    const actions: { text: string; tab: Tab; href?: string; tone: "warn" | "bad" }[] = [
      ...openCases.filter((c) => ["submitted", "received", "in-progress", "on-hold", "escalated"].includes(c.status)).map((c) => ({ text: t(c.kind === "incident" ? (c.priority === "urgent" ? "{ref}: {name} reported a problem (urgent)" : "{ref}: {name} reported a problem") : (c.priority === "urgent" ? "{ref}: {name} needs something done (urgent)" : "{ref}: {name} needs something done"), { ref: c.ref, name: holderOf(st, c.holderId).name }), tab: "requests" as Tab, tone: (c.kind === "incident" || c.priority === "urgent" ? "bad" : "warn") as "bad" | "warn" })),
      ...expectedDeliveries.map((x) => ({ text: x.expectedOn ? t("Delivery {ref} from {name} is on its way ({date}): confirm what arrives", { ref: x.ref, name: holderOf(st, x.holderId).name, date: fmtDate(x.expectedOn) }) : t("Delivery {ref} from {name} is on its way: confirm what arrives", { ref: x.ref, name: holderOf(st, x.holderId).name }), tab: "requests" as Tab, tone: "warn" as const })),
      ...awaiting.map((c) => {
        const v = awaitingVersion(c)!; const last = c.offers?.at(-1); const s = shopOf(c.shopId);
        const offer = c.model === "consignment" ? t("consignment at {pct}% commission", { pct: v.snapshot.terms.salesSharePct }) : s && v.snapshot.terms.monthlyRent !== rentOf(s, v.snapshot.shelf.slot) ? t("an offer of {rent}/mo (listed {listed})", { rent: eur(v.snapshot.terms.monthlyRent), listed: eur(rentOf(s, v.snapshot.shelf.slot)) }) : t("a rental at your listed price");
        const next = last?.by === "owner" ? t("waiting for their reply") : offerExpired(v) ? t("your offer expired: issue it again") : t("issue your formal offer");
        return { text: t("{name} wants {shelf}: {offer} — {next}", { name: holderOf(st, c.holderId).name, shelf: v.snapshot.shelf.label, offer, next }), tab: "overview" as Tab, href: `/contracts/${c.id}`, tone: "warn" as const };
      }),
      ...pendingProducts.map((l) => ({ text: t("Approve or reject {qty} × {product} from {name}", { qty: l.initialQty, product: l.name, name: holderOf(st, l.holderId).name }), tab: "products" as Tab, tone: "warn" as const })),
      ...expiredOnShelf.map((l) => ({ text: t("{product} is past its expiry date ({date}) with {count} on the shelf", { product: l.name, date: fmtDate(l.expiry!), count: l.available }), tab: "products" as Tab, tone: "bad" as const })),
      ...overdue.map((i) => ({ text: t("Rent overdue: {label} ({amount})", { label: tm(i.label), amount: eur(i.total + lateFeeFor(st, i)) }), tab: "money" as Tab, href: `/contracts/${i.contractId}`, tone: "bad" as const })),
      ...refundRequests.map((o) => ({ text: t("Refund requested on {ref} ({product}) — InRaf decides", { ref: o.ref, product: o.productName }), tab: "orders" as Tab, tone: "warn" as const })),
      ...renewals.map((c) => ({ text: t("{ref} ends {date} — renew or re-let the shelf", { ref: c.ref, date: fmtDate(executedVersion(c)!.snapshot.terms.end) }), tab: "overview" as Tab, href: `/contracts/${c.id}`, tone: "warn" as const })),
      ...shops.filter((s) => !s.seeded).flatMap((s) => [
        ...(s.status === "pending" && !s.registration ? [{ text: t("{shop}: add your business registration number so InRaf can approve it", { shop: s.name }), tab: "stores" as Tab, href: `/owner-dashboard/shops/${s.id}`, tone: "bad" as const }] : []),
        ...(s.status === "suspended" ? [{ text: s.statusNote ? t("{shop} is suspended: {note}", { shop: s.name, note: s.statusNote }) : t("{shop} is suspended", { shop: s.name }), tab: "stores" as Tab, tone: "bad" as const }] : []),
        ...(!s.hours ? [{ text: t("{shop}: add your opening hours", { shop: s.name }), tab: "stores" as Tab, href: `/owner-dashboard/shops/${s.id}`, tone: "warn" as const }] : []),
      ]),
    ];
    return { cases, openCases, deliveries, expectedDeliveries, dueNow, upcoming, shops, ids, shopOf, contracts, awaiting, active, renewals, tokens, totalShelves, listings, pendingProducts, onSale, expiredOnShelf, lowStock, orders, captured, refundRequests, invoices, overdue, sumInv, share, last30, actions };
  }, [st, shops]);
}
type D = ReturnType<typeof useDerived>;

// ---------- overview ----------
function Overview({ st, d, setTab }: { st: State; d: D; setTab: (t: Tab) => void }) {
  const occ = d.totalShelves ? Math.round((d.tokens.length / d.totalShelves) * 100) : 0;
  const units = d.onSale.reduce((a, l) => a + l.available, 0);
  const gross30 = round2(d.last30.reduce((a, o) => a + o.subtotal, 0));
  const Kpi = ({ label, value, sub, to, testId }: { label: string; value: string; sub?: string; to: Tab; testId: string }) => (
    <button type="button" onClick={() => setTab(to)} className="rounded-3xl border border-border p-4 text-start transition hover:border-primary/40" data-testid={testId}>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-display mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </button>
  );
  const notices = st.notifications.filter((n) => n.role === "owner").slice().reverse().slice(0, 6);
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label={t("Shelves rented")} value={`${d.tokens.length} / ${d.totalShelves}`} sub={t("{pct}% taken · {count} active contract", { pct: occ, count: d.active.length }, "{pct}% taken · {count} active contracts")} to="shelves" testId="kpi-occupancy" />
        <Kpi label={t("Rent collected")} value={eur(d.sumInv("paid"))} sub={t("{due} due now · {overdue} overdue · {upcoming} upcoming", { due: eur(d.dueNow), overdue: eur(d.sumInv("overdue")), upcoming: eur(d.upcoming) })} to="money" testId="kpi-rent" />
        <Kpi label={t("Sales at your store, 30 days")} value={eur(gross30)} sub={t("{count} paid order · your share {share} to date", { count: d.last30.length, share: eur(d.share.earned) }, "{count} paid orders · your share {share} to date")} to="orders" testId="kpi-sales" />
        <Kpi label={t("On your shelves")} value={t("{count} unit", { count: units }, "{count} units")} sub={t("{count} product on sale · {pending} to approve", { count: d.onSale.length, pending: d.pendingProducts.length }, "{count} products on sale · {pending} to approve")} to="products" testId="kpi-stock" />
      </div>

      <Card testId="card-actions">
        <p className="flex items-center gap-2 font-display text-xl font-bold"><AlertTriangle className="h-5 w-5 text-primary" />{t("Needs your attention")} <span className="text-sm font-normal text-muted-foreground">{d.actions.length}</span></p>
        {d.actions.length === 0 ? <p className="mt-2 text-sm text-muted-foreground" data-testid="no-actions">{t("Nothing waiting for you right now.")}</p> : (
          <ul className="mt-3 divide-y divide-border">
            {d.actions.map((a, i) => (
              <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
                <span className={`h-2 w-2 shrink-0 rounded-full ${a.tone === "bad" ? "bg-destructive" : "bg-amber-500"}`} />
                <span className="flex-1">{a.text}</span>
                {a.href ? <Link href={a.href} className="text-sm font-semibold text-primary underline" data-testid={`action-${i}`}>{t("Open")}</Link>
                  : <button type="button" onClick={() => setTab(a.tab)} className="text-sm font-semibold text-primary underline" data-testid={`action-${i}`}>{t("Open")}</button>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <p className="font-display text-lg font-bold">{t("Your stores")}</p>
          <ul className="mt-3 space-y-3">
            {d.shops.map((s) => {
              const taken = d.tokens.filter((t) => t.shopId === s.id).length;
              return (
                <li key={s.id} className="flex items-center gap-3 text-sm">
                  <StoreIcon className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1"><b>{s.name}</b> <span className="text-muted-foreground">· {s.city}, {t(countryName(s.country))}{s.hours ? ` · ${s.hours}` : ""}</span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-primary" style={{ width: `${(taken / Math.max(1, slotsOf(s))) * 100}%` }} /></span></span>
                  <span className="text-xs text-muted-foreground">{taken}/{slotsOf(s)}</span>
                  <StatusPill s={s.closedAt ? "closed" : s.status} />
                </li>
              );
            })}
          </ul>
        </Card>
        <Card>
          <div className="flex items-center justify-between"><p className="font-display text-lg font-bold">{t("Latest updates")}</p><Link href="/notifications" className="text-sm text-primary underline">{t("All notifications")}</Link></div>
          {notices.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">{t("No updates yet.")}</p> : (
            <ul className="mt-3 space-y-2 text-sm">{notices.map((n) => <li key={n.id}>{n.link ? <Link href={n.link} className="hover:underline"><b>{tm(n.title)}.</b> <span className="text-muted-foreground">{tm(n.body)}</span></Link> : <><b>{tm(n.title)}.</b> <span className="text-muted-foreground">{tm(n.body)}</span></>} <span className="text-xs text-muted-foreground">· {fmtDate(n.at.slice(0, 10))}</span></li>)}</ul>
          )}
        </Card>
      </div>
      {st.requests.length > 0 && <Applications st={st} />}
    </div>
  );
}

function Applications({ st }: { st: State }) {
  return (
    <Card testId="my-applications">
      <p className="font-display text-lg font-bold">{t("Your applications")}</p>
      <div className="mt-3 space-y-2">
        {st.requests.slice().reverse().map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border p-3 text-sm" data-testid={`row-my-application-${r.id}`}>
            <div className="min-w-0 flex-1"><p className="font-medium">{r.ref} · {r.business.name}</p><p className="text-xs text-muted-foreground">{r.offers.map((o) => t(OFFER_LABEL[o] ?? o)).join(" · ")} · {fmtDate(r.createdAt.slice(0, 10))}{r.statusNote ? ` · ${r.statusNote}` : ""}</p></div>
            <Pill tone={toneFor(r.status)}>{r.status === "received" ? t("with InRaf") : t(r.status)}</Pill>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------- store requests from makers ----------
function Requests({ st, d, act, pending, name }: { st: State; d: D; act: Act; pending: boolean; name: string }) {
  const [f, setF] = useState<"open" | "deliveries" | "closed" | "all">("open");
  const rows = d.cases.filter((c) => f === "all" || (f === "open" && caseIsOpen(c)) || (f === "closed" && !caseIsOpen(c)));
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t("Makers ask your store to restock, rearrange, photograph, count or check their shelf, and report problems here. Acknowledge, assign a staff member, and mark it done with a note and photos: the maker then checks your evidence. Confirm what arrives in each delivery so their stock is right.")}</p>
      <div className="flex flex-wrap gap-2">{([["open", t("Open ({count})", { count: d.cases.filter(caseIsOpen).length })], ["deliveries", t("Deliveries ({count} expected)", { count: d.expectedDeliveries.length })], ["closed", t("Closed")], ["all", t("All")]] as const).map(([k, l]) => <button key={k} onClick={() => setF(k)} aria-pressed={f === k} className={`rounded-full border px-3 py-1.5 text-sm ${f === k ? "border-foreground bg-foreground text-background" : "border-border"}`} data-testid={`filter-requests-${k}`}>{l}</button>)}</div>
      {f === "deliveries"
        ? (d.deliveries.length === 0 ? <Empty title={t("No deliveries")} /> : d.deliveries.map((x) => <DeliveryCard key={x.id} st={st} d={x} viewer="owner" act={act} pending={pending} />))
        : (rows.length === 0 ? <Empty title={t("Nothing here")} text={t("Requests from makers renting your shelves appear here.")} /> : rows.map((c) => <CaseCard key={c.id} st={st} c={c} viewer="owner" viewerName={name} act={act} pending={pending} defaultOpen={c.status === "submitted"} />))}
    </div>
  );
}

// ---------- products & stock ----------
const NOT_ON_SALE = ["inactive", "rejected", "approved", "draft"];
function Products({ st, d, act, pending }: { st: State; d: D; act: Act; pending: boolean }) {
  const [f, setF] = useState<"all" | "pending" | "active" | "low" | "expiring" | "expired" | "inactive">("all");
  const rows = d.listings.filter((l) => f === "all" || (f === "pending" && l.status === "pending") || (f === "active" && l.status === "active") || (f === "low" && isLowStock(l))
    || (f === "expiring" && expiresSoon(l)) || (f === "expired" && isExpired(l) && l.available > 0) || (f === "inactive" && NOT_ON_SALE.includes(l.status)));
  const filters: [typeof f, string, number][] = [["all", t("All"), d.listings.length], ["pending", t("To approve"), d.pendingProducts.length], ["active", t("On sale"), d.onSale.length], ["low", t("Low stock"), d.lowStock.length],
    ["expiring", t("Expiring ≤30 days"), d.listings.filter(expiresSoon).length], ["expired", t("Expired on shelf"), d.expiredOnShelf.length], ["inactive", t("Not on sale"), d.listings.filter((l) => NOT_ON_SALE.includes(l.status)).length]];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">{filters.map(([k, l, n]) => <button key={k} onClick={() => setF(k)} aria-pressed={f === k} className={`rounded-full border px-3 py-1.5 text-sm ${f === k ? "border-foreground bg-foreground text-background" : "border-border"}`} data-testid={`filter-products-${k}`}>{l} <span className="opacity-60">{n}</span></button>)}</div>
      <p className="text-xs text-muted-foreground">{t("Makers own their products and set their prices and stock. You approve what goes on your shelves; if something is unsafe or expired, suspend the shelf in the Shelves tab and the maker is told.")}{OFFLINE ? ` ${t("When a shopper pays at your till, record it with “Sold at till” so the stock and the maker's earnings stay right.")}` : ""}</p>
      {rows.length === 0 ? <Empty title={t("No products here")} /> : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[820px] text-start text-sm" data-testid="table-products">
            <thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="p-3">{t("Product")}</th><th className="p-3">{t("Maker · shelf")}</th><th className="p-3">{t("Price")}</th><th className="p-3">{t("Stock")}</th><th className="p-3">{t("Sold / returned")}</th><th className="p-3">{t("Expiry")}</th><th className="p-3">{t("Status")}</th><th className="p-3" /></tr></thead>
            <tbody>
              {rows.map((l) => {
                const s = d.shopOf(l.shopId)!; const tok = st.tokens.find((x) => x.id === l.tokenId);
                return (
                  <tr key={l.id} className="border-t border-border align-top" data-testid={`row-product-${l.id}`}>
                    <td className="p-3"><div className="flex items-center gap-3"><ProductImage color={l.color} url={l.imageUrl} name={l.name} className="h-10 w-10" /><div><p className="font-medium">{l.name}</p><p className="text-xs text-muted-foreground">{t("{sku} · {category} · from {country}", { sku: l.sku, category: t(categoryLabel(l.category)), country: t(countryName(l.origin)) })}</p></div></div></td>
                    <td className="p-3 text-xs">{holderOf(st, l.holderId).name}<br /><span className="text-muted-foreground">{s.name} · {tok ? shelfLabel(s, tok.slot) : "—"}</span></td>
                    <td className="p-3 tabular-nums">{eur(l.retail)}{l.wasPrice ? <span className="block text-xs text-muted-foreground line-through">{eur(l.wasPrice)}</span> : null}</td>
                    <td className="p-3 tabular-nums">{l.available} / {l.initialQty}{isLowStock(l) && <span className="block text-xs text-amber-700">{t("low")}</span>}</td>
                    <td className="p-3 tabular-nums">{l.sold} / {l.returned}</td>
                    <td className="p-3 text-xs">{l.expiry ? <span className={isExpired(l) ? "font-semibold text-destructive" : expiresSoon(l) ? "text-amber-700" : ""}>{fmtDate(l.expiry)} · {isExpired(l) ? t("expired") : t("{count} day", { count: daysUntil(l.expiry) }, "{count} days")}</span> : "—"}</td>
                    <td className="p-3"><StatusPill s={l.status} />{l.statusNote && <p className="mt-1 text-xs text-muted-foreground">{l.statusNote}</p>}</td>
                    <td className="p-3">{OFFLINE && <TillSale l={l} act={act} pending={pending} />}{l.status === "pending" && (
                      <div className="flex gap-1">
                        <SmallButton tone="solid" disabled={pending} onClick={() => act(() => actions.decideListing(l.id, true, ""), t("Product approved"))} testId={`button-approve-${l.id}`}><Check className="h-4 w-4" />{t("Approve")}</SmallButton>
                        <SmallButton disabled={pending} onClick={() => { const n = window.prompt(t("Reason for rejection (shown to the maker)")); if (n !== null) act(() => actions.decideListing(l.id, false, n), t("Product rejected")); }} testId={`button-reject-${l.id}`}><X className="h-4 w-4" />{t("Reject")}</SmallButton>
                      </div>
                    )}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ---------- orders & sales ----------
function Orders({ st, d, act, pending }: { st: State; d: D; act: Act; pending: boolean }) {
  const [f, setF] = useState<"all" | "paid" | "refunds" | "refunded" | "other">("all");
  const rows = d.orders.filter((o) => f === "all" || (f === "paid" && paid(o)) || (f === "refunds" && o.refund?.status === "requested") || (f === "refunded" && o.payment === "refunded") || (f === "other" && ["failed", "cancelled", "authorized"].includes(o.payment)));
  const gross = round2(d.captured.reduce((a, o) => a + o.subtotal, 0));
  const refunded = d.orders.filter((o) => o.payment === "refunded");
  const exportCsv = () => downloadBlob(`inraf-orders-${today()}.csv`, toCsv(rows.map((o) => ({ ref: o.ref, date: when(o), store: d.shopOf(o.shopId)?.name, product: o.productName, sku: o.sku, qty: o.qty, unit: o.unit, subtotal: o.subtotal, tax: o.tax, your_share: o.shopShare ?? 0, payment: o.payment, refund: o.refund?.status ?? "", maker: holderOf(st, o.holderId).name }))), "text/csv");
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label={t("Paid orders")} value={String(d.captured.length)} sub={t("{amount} in product sales", { amount: eur(gross) })} testId="stat-paid-orders" />
        <Stat label={t("Your share of sales")} value={eur(d.share.earned)} sub={t("only on share-of-sales or consignment contracts")} />
        <Stat label={t("Refunded")} value={String(refunded.length)} sub={eur(round2(refunded.reduce((a, o) => a + o.subtotal, 0)))} />
        <Stat label={t("Refunds waiting")} value={String(d.refundRequests.length)} sub={OFFLINE ? t("you refund till sales yourself") : t("InRaf decides refunds")} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {([["all", t("All")], ["paid", t("Paid")], ["refunds", t("Refund requested")], ["refunded", t("Refunded")], ["other", t("Unpaid / cancelled")]] as const).map(([k, l]) => <button key={k} onClick={() => setF(k)} aria-pressed={f === k} className={`rounded-full border px-3 py-1.5 text-sm ${f === k ? "border-foreground bg-foreground text-background" : "border-border"}`} data-testid={`filter-orders-${k}`}>{l}</button>)}
        <span className="flex-1" />
        <SmallButton onClick={exportCsv} disabled={rows.length === 0} testId="button-export-orders"><Download className="h-4 w-4" />{t("Export CSV")}</SmallButton>
      </div>
      <p className="text-xs text-muted-foreground">{OFFLINE ? t("Shoppers pay at your till. Record each sale in Products & stock (“Sold at till”), and record any refund you give here. The maker sees every sale and refund.") : t("Shoppers pay by scanning the QR on the shelf, so there's nothing for you to pack or ship: the product leaves your store with the shopper. Payments are simulated today.")}</p>
      {rows.length === 0 ? <Empty title={t("No orders yet")} text={t("Orders appear here as soon as a shopper buys from a shelf in your store.")} /> : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-start text-sm" data-testid="table-orders">
            <thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="p-3">{t("Order")}</th><th className="p-3">{t("Product")}</th><th className="p-3">{t("Qty")}</th><th className="p-3">{t("Sale")}</th><th className="p-3">{t("Your share")}</th><th className="p-3">{t("Payment")}</th><th className="p-3">{t("Refund")}</th></tr></thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} className="border-t border-border" data-testid={`row-order-${o.id}`}>
                  <td className="p-3"><p className="font-medium">{o.ref}</p><p className="text-xs text-muted-foreground">{fmtDate(when(o))} · {d.shopOf(o.shopId)?.name}</p></td>
                  <td className="p-3">{o.productName}<p className="text-xs text-muted-foreground">{holderOf(st, o.holderId).name}</p></td>
                  <td className="p-3 tabular-nums">{o.qty}</td>
                  <td className="p-3 tabular-nums">{eur(o.subtotal)}</td>
                  <td className="p-3 tabular-nums">{o.shopShare ? `${eur(o.payment === "refunded" ? 0 : o.shopShare)} (${o.sharePct}%)` : "—"}</td>
                  <td className="p-3"><StatusPill s={o.payment} /></td>
                  <td className="p-3">{o.refund ? <StatusPill s={o.refund.status} /> : OFFLINE ? <TillRefund o={o} act={act} pending={pending} /> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ---------- renters & shoppers ----------
function Renters({ st, d }: { st: State; d: D }) {
  const holderIds = [...new Set(d.contracts.map((c) => c.holderId))];
  const shoppers = new Map<string, { orders: number; spent: number; last: string }>();
  d.captured.forEach((o) => { const k = o.customerLabel; const x = shoppers.get(k) ?? { orders: 0, spent: 0, last: "" }; x.orders++; x.spent = round2(x.spent + o.subtotal); x.last = when(o) > x.last ? when(o) : x.last; shoppers.set(k, x); });
  return (
    <div className="space-y-6">
      <section>
        <h2 className="font-display text-xl font-bold">{t("Makers renting from you")} <span className="text-sm font-normal text-muted-foreground">{holderIds.length}</span></h2>
        <p className="text-xs text-muted-foreground">{t("The businesses and people who rent your shelves. You deal with them through offers and contracts on InRaf.")}</p>
        {holderIds.length === 0 ? <div className="mt-3"><Empty title={t("No renters yet")} /></div> : (
          <Card className="mt-3 overflow-x-auto p-0">
            <table className="w-full min-w-[720px] text-start text-sm" data-testid="table-renters">
              <thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="p-3">{t("Maker")}</th><th className="p-3">{t("Contracts")}</th><th className="p-3">{t("Shelves")}</th><th className="p-3">{t("Rent paid to you")}</th><th className="p-3">{t("Their sales here")}</th><th className="p-3" /></tr></thead>
              <tbody>
                {holderIds.map((h) => {
                  const m = holderOf(st, h); const cs = d.contracts.filter((c) => c.holderId === h);
                  const rentPaid = round2(d.invoices.filter((i) => cs.some((c) => c.id === i.contractId) && invoiceStatus(i) === "paid").reduce((a, i) => a + i.total, 0));
                  const sales = d.captured.filter((o) => o.holderId === h);
                  const latest = cs[cs.length - 1];
                  return (
                    <tr key={h} className="border-t border-border" data-testid={`row-renter-${h}`}>
                      <td className="p-3"><p className="font-medium">{m.name}</p><p className="text-xs text-muted-foreground">{t(m.kind)}{m.country ? ` · ${t(countryName(m.country))}` : ""}</p></td>
                      <td className="p-3 text-xs">{cs.map((c) => <span key={c.id} className="me-1 inline-block"><StatusPill s={contractStatus(c)} /></span>)}</td>
                      <td className="p-3 tabular-nums">{d.tokens.filter((x) => x.holderId === h).length}</td>
                      <td className="p-3 tabular-nums">{eur(rentPaid)}</td>
                      <td className="p-3 tabular-nums">{sales.length} · {eur(round2(sales.reduce((a, o) => a + o.subtotal, 0)))}</td>
                      <td className="p-3">{latest && <Link href={`/contracts/${latest.id}`} className="text-sm text-primary underline">{t("Contract")}</Link>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        )}
      </section>
      <section>
        <h2 className="font-display text-xl font-bold">{t("Shoppers")} <span className="text-sm font-normal text-muted-foreground">{shoppers.size}</span></h2>
        <p className="text-xs text-muted-foreground">{t("Shoppers buy by QR without giving their name or contact details, so InRaf shows each one only by a customer number. No personal data is shared with stores.")}</p>
        {shoppers.size === 0 ? <div className="mt-3"><Empty title={t("No paid orders yet")} /></div> : (
          <Card className="mt-3 overflow-x-auto p-0">
            <table className="w-full min-w-[480px] text-start text-sm" data-testid="table-shoppers">
              <thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="p-3">{t("Customer")}</th><th className="p-3">{t("Orders")}</th><th className="p-3">{t("Spent")}</th><th className="p-3">{t("Last order")}</th></tr></thead>
              <tbody>{[...shoppers.entries()].sort((a, b) => b[1].spent - a[1].spent).map(([k, x]) => <tr key={k} className="border-t border-border"><td className="p-3">{tm(k)}</td><td className="p-3 tabular-nums">{x.orders}</td><td className="p-3 tabular-nums">{eur(x.spent)}</td><td className="p-3">{fmtDate(x.last)}</td></tr>)}</tbody>
            </table>
          </Card>
        )}
      </section>
    </div>
  );
}

// ---------- shelves ----------
const unitName = (s: Shop, slot: number) => { const u = unitAt(s, slot); const l = u && spotInfo(placeOf(s), u.spot.id)?.label; return l ? `${t(l)}${u.of > 1 ? ` ${u.n}` : ""}` : null; };
function Shelves({ st, d, act, pending }: { st: State; d: D; act: Act; pending: boolean }) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {d.shops.map((s) => {
        const slots = allSlots(s);
        return (
          <Card key={s.id} testId={`card-occupancy-${s.id}`}>
            <div className="flex items-center justify-between"><p className="font-display text-lg font-bold">{s.name}</p><StatusPill s={s.closedAt ? "closed" : s.status} /></div>
            <p className="text-sm text-muted-foreground" data-testid={`text-rented-${s.id}`}>{s.spaces ? t("{taken} of {total} spaces taken", { taken: d.tokens.filter((x) => x.shopId === s.id).length, total: slots.length }) : t("{taken} of {total} shelves taken · {w}×{h}×{d} cm each", { taken: d.tokens.filter((x) => x.shopId === s.id).length, total: slotsOf(s), w: s.shelf.widthCm, h: s.shelf.heightCm, d: s.shelf.depthCm })}</p>
            <ul className="mt-3 divide-y divide-border text-sm">
              {slots.map((slot) => {
                const tok = d.tokens.find((x) => x.shopId === s.id && x.slot === slot);
                const c: Contract | undefined = tok && st.contracts.find((x) => x.id === tok.contractId);
                const cs = c ? contractStatus(c) : null;
                const units = tok ? st.listings.filter((l) => l.tokenId === tok.id && l.status === "active").reduce((a, l) => a + l.available, 0) : 0;
                const end = c && executedVersion(c)?.snapshot.terms.end;
                return (
                  <li key={slot} className="flex flex-wrap items-center gap-2 py-2" data-testid={`shelf-${s.id}-${slot}`}>
                    <span className="w-24 font-mono text-xs">{shelfLabel(s, slot)}{unitName(s, slot) && <span className="block font-sans text-muted-foreground">{unitName(s, slot)}</span>}</span>
                    <span className="min-w-0 flex-1">{tok ? <>{holderOf(st, tok.holderId).name}<span className="block text-xs text-muted-foreground">{t("{count} unit on sale", { count: units }, "{count} units on sale")}{end ? ` · ${t("until {date}", { date: fmtDate(end) })}` : ""}{c?.model === "consignment" ? ` · ${t("consignment")}` : ""}</span></> : <span className="text-muted-foreground">{t("Free{vacant}", { vacant: "" }) /* an empty shelf; plain "Free" means no charge */}</span>}</span>
                    {tok?.suspended && <Pill tone="bad">{t("suspended")}</Pill>}
                    {c && cs && <Link href={`/contracts/${c.id}`}><StatusPill s={cs} /></Link>}
                    {tok && !s.seeded && cs === "active" && (
                      <SmallButton tone={tok.suspended ? "outline" : "danger"} disabled={pending} onClick={() => { const n = tok.suspended ? "Reinstated by owner" : window.prompt(t("Why suspend sales on this shelf? (the maker sees this)")); if (n !== null) act(() => actions.setShelfSuspended(tok.id, !tok.suspended, n), tok.suspended ? t("Shelf reinstated") : t("Shelf suspended")); }} testId={`button-suspend-${tok.id}`}>{tok.suspended ? t("Reinstate") : t("Suspend")}</SmallButton>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}

// ---------- money ----------
function Money({ st, d, act, pending }: { st: State; d: D; act: Act; pending: boolean }) {
  const deposits = round2(d.invoices.filter((i) => i.kind === "deposit" && invoiceStatus(i) === "paid").reduce((a, i) => a + i.total, 0));
  const rows = d.invoices.slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const exportCsv = () => downloadBlob(`inraf-rent-${today()}.csv`, toCsv(rows.map((i) => { const c = d.contracts.find((x) => x.id === i.contractId)!; return { invoice: i.ref, contract: c.ref, store: d.shopOf(c.shopId)?.name, maker: holderOf(st, c.holderId).name, label: i.label, kind: i.kind, due: i.dueDate, amount: i.amount, tax: i.tax, total: i.total, status: invoiceStatus(i), late_fee: i.lateFee ?? (invoiceStatus(i) === "overdue" ? lateFeeFor(st, i) : 0), receipt: i.receiptRef ?? "" }; })), "text/csv");
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label={t("Rent collected")} value={eur(round2(d.sumInv("paid") - deposits))} testId="text-earnings" />
        <Stat label={t("Deposits held")} value={eur(deposits)} sub={t("returned to makers at the end")} />
        <Stat label={t("Due now")} value={eur(d.dueNow)} sub={t("{amount} more scheduled later in the term", { amount: eur(d.upcoming) })} />
        <Stat label={t("Overdue (+ late fees)")} value={eur(d.sumInv("overdue"))} />
        <Stat label={t("Share of sales")} value={eur(d.share.earned)} sub={t("{amount} settled to you", { amount: eur(d.share.settled) })} testId="text-share-earned" />
      </div>
      {OFFLINE && <Card><MakerSettlements st={st} shopIds={d.ids} act={act} pending={pending} /></Card>}
      <p className="text-xs text-muted-foreground">{OFFLINE ? t("InRaf doesn't hold your money and takes nothing from rent or sales. Renters pay you directly; confirm each payment when it arrives so they get a receipt.") : t("InRaf takes nothing from rent. Payments are simulated in this demo: no money moves.")}</p>
      <Card className="overflow-x-auto p-0">
        <div className="flex items-center justify-between p-3"><p className="font-semibold">{t("Rent and deposit invoices")}</p><SmallButton onClick={exportCsv} disabled={rows.length === 0} testId="button-export-rent"><Download className="h-4 w-4" />{t("Export CSV")}</SmallButton></div>
        {rows.length === 0 ? <p className="px-3 pb-4 text-sm text-muted-foreground">{t("No rent schedule yet: it starts when a contract becomes active.")}</p> : (
          <table className="w-full min-w-[640px] text-start text-sm" data-testid="table-invoices">
            <thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="p-3">{t("Invoice")}</th><th className="p-3">{t("Maker")}</th><th className="p-3">{t("Due")}</th><th className="p-3">{t("Total")}</th><th className="p-3">{t("Status")}</th></tr></thead>
            <tbody>{rows.map((i) => { const c = d.contracts.find((x) => x.id === i.contractId)!; return (
              <tr key={i.id} className="border-t border-border"><td className="p-3"><Link href={`/contracts/${c.id}`} className="hover:underline">{c.ref} · {tm(i.label)}</Link><p className="text-xs text-muted-foreground">{i.ref}{i.receiptRef ? ` · ${t("receipt {ref}", { ref: i.receiptRef })}` : ""}</p>{OFFLINE && <InvoiceNote inv={i} />}</td><td className="p-3">{holderOf(st, c.holderId).name}</td><td className="p-3">{fmtDate(i.dueDate)}</td><td className="p-3 tabular-nums">{eur(i.total)}</td><td className="p-3"><StatusPill s={invoiceStatus(i)} />{OFFLINE && <div className="mt-1 flex flex-wrap gap-1"><ConfirmPaid inv={i} act={act} pending={pending} /><ReturnDeposit inv={i} ended={!!c.terminatedAt || (executedVersion(c)?.snapshot.terms.end ?? "9999") <= today()} act={act} pending={pending} /></div>}</td></tr>
            ); })}</tbody>
          </table>
        )}
      </Card>
      <PlanPanel st={st} shops={d.shops} act={act} pending={pending} />
      <Card testId="card-plan-invoices"><h3 className="font-display text-lg font-bold">{t("Plan invoices")}</h3><PlanInvoices st={st} rows={st.planInvoices.filter((f) => d.ids.has(f.shopId))} viewer="owner" act={act} pending={pending} /></Card>
    </div>
  );
}

// ---------- analytics ----------
function Analytics({ d }: { d: D }) {
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 86400e3).toISOString().slice(0, 10));
  const byDay = days.map((day) => round2(d.captured.filter((o) => when(o) === day).reduce((a, o) => a + o.subtotal, 0)));
  const max = Math.max(1, ...byDay);
  const top = new Map<string, { name: string; qty: number; sales: number }>();
  d.captured.forEach((o) => { const x = top.get(o.listingId) ?? { name: o.productName, qty: 0, sales: 0 }; x.qty += o.qty; x.sales = round2(x.sales + o.subtotal); top.set(o.listingId, x); });
  const issued = d.invoices.filter((i) => i.dueDate <= today());
  const collected = issued.filter((i) => invoiceStatus(i) === "paid").length;
  return (
    <div className="space-y-5">
      <Card testId="card-sales-chart">
        <p className="flex items-center gap-2 font-display text-lg font-bold"><BarChart3 className="h-5 w-5 text-primary" />{t("Product sales at your store, last 30 days")}</p>
        {byDay.every((v) => v === 0) ? <p className="mt-2 text-sm text-muted-foreground">{t("No paid sales in the last 30 days.")}</p> : (
          <svg viewBox="0 0 600 160" className="mt-4 max-h-56 w-full" role="img" aria-label={t("Daily product sales, last 30 days")}>
            {byDay.map((v, i) => <rect key={i} x={i * 20 + 2} y={140 - (v / max) * 130} width={16} height={(v / max) * 130} rx={3} className="fill-primary"><title>{`${fmtDate(days[i])}: ${eur(v)}`}</title></rect>)}
            <line x1={0} y1={140.5} x2={600} y2={140.5} className="stroke-border" />
            <text x={0} y={156} fontSize={8} className="fill-muted-foreground">{fmtDate(days[0])}</text>
            <text x={600} y={156} textAnchor="end" fontSize={8} className="fill-muted-foreground">{t("today")}</text>
          </svg>
        )}
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <p className="font-display text-lg font-bold">{t("Best-selling products")}</p>
          {top.size === 0 ? <p className="mt-2 text-sm text-muted-foreground">{t("No paid sales yet.")}</p> : (
            <ol className="mt-3 space-y-2 text-sm">{[...top.values()].sort((a, b) => b.sales - a.sales).slice(0, 8).map((p, i) => <li key={i} className="flex justify-between gap-3"><span>{i + 1}. {p.name}</span><span className="tabular-nums text-muted-foreground">{t("{count} sold · {amount}", { count: p.qty, amount: eur(p.sales) })}</span></li>)}</ol>
          )}
        </Card>
        <Card>
          <p className="font-display text-lg font-bold">{t("Store performance")}</p>
          <table className="mt-3 w-full text-start text-sm">
            <thead className="text-xs text-muted-foreground"><tr><th className="py-1">{t("Store")}</th><th className="py-1">{t("Shelves taken")}</th><th className="py-1">{t("Paid orders")}</th><th className="py-1">{t("Sales")}</th></tr></thead>
            <tbody>{d.shops.map((s) => { const os = d.captured.filter((o) => o.shopId === s.id); return <tr key={s.id} className="border-t border-border"><td className="py-1.5">{s.name}</td><td className="py-1.5 tabular-nums">{d.tokens.filter((x) => x.shopId === s.id).length}/{slotsOf(s)}</td><td className="py-1.5 tabular-nums">{os.length}</td><td className="py-1.5 tabular-nums">{eur(round2(os.reduce((a, o) => a + o.subtotal, 0)))}</td></tr>; })}</tbody>
          </table>
          <p className="mt-3 text-xs text-muted-foreground">{issued.length ? t("Rent invoices paid, of those already due: {paid} of {total} ({pct}%).", { paid: collected, total: issued.length, pct: Math.round((collected / issued.length) * 100) }) : t("Rent invoices paid, of those already due: {paid} of {total}.", { paid: collected, total: issued.length })}</p>
        </Card>
      </div>
    </div>
  );
}

// ---------- store & settings ----------
function Stores({ st, d, act, session }: { st: State; d: D; act: Act; session: ReturnType<typeof useSession> }) {
  return (
    <div className="space-y-5">
      <div className="grid gap-5 md:grid-cols-2">
        {d.shops.map((s) => {
          const rented = st.tokens.filter((x) => x.shopId === s.id).length;
          const checks: [boolean, string][] = [
            [!!s.registration || s.seeded, t("Business registration number")], [s.photos.some((p) => p.kind === "front"), t("Photo of the shop front")],
            [s.photos.some((p) => p.kind === "shelf"), t("Photo of the shelf")], [!!s.hours, t("Opening hours")], [s.status === "approved", t("Approved by InRaf")],
          ];
          return (
            <Card key={s.id} testId={`card-listing-${s.id}`}>
              <IsoFloor width={s.width} depth={s.depth} bricks={s.bricks} hue={s.hue} />
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-display text-xl font-bold">{s.name}</p>
                  <p className="text-sm text-muted-foreground">{s.address || `${s.location}, ${s.city}`}, {t(countryName(s.country))}</p>
                  <p className="text-sm text-muted-foreground">{s.hours ? t("Open {hours}", { hours: s.hours }) : t("Opening hours not set")} · {t("{price}/mo per shelf", { price: eur(s.price) })} · {t("min {count} month", { count: s.terms.months }, "min {count} months")}</p>
                  <div className="mt-1 flex gap-2"><Pill testId={`status-store-${s.id}`} tone={toneFor(s.status)}>{t(s.status)}</Pill>{s.seeded && <Pill tone="mute">{t("sample")}</Pill>}</div>
                  {s.statusNote && <p className="mt-1 text-xs text-muted-foreground">{s.statusNote}</p>}
                </div>
                {isMine(s, session) && (
                  <div className="flex gap-1">
                    <Link href={`/owner-dashboard/shops/${s.id}`} aria-label={t("Edit store")} className="rounded-full p-2 text-muted-foreground hover:bg-muted" data-testid={`link-edit-${s.id}`}><Pencil className="h-4 w-4" /></Link>
                    <button aria-label={t("Remove listing")} disabled={rented > 0} title={rented ? t("Has rentals on record") : t("Remove")}
                      onClick={() => { if (window.confirm(session.live ? t("Remove this store from InRaf?") : t("Remove this demo store?"))) act(() => actions.deleteShop(s.id), t("Store removed")); }}
                      className="rounded-full p-2 text-muted-foreground transition hover:bg-muted disabled:opacity-30" data-testid={`button-delete-${s.id}`}><Trash2 className="h-4 w-4" /></button>
                  </div>
                )}
              </div>
              <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2" data-testid={`checklist-${s.id}`}>
                {checks.map(([ok, l]) => <li key={l} className={`flex items-center gap-1.5 ${ok ? "" : "text-muted-foreground"}`}>{ok ? <Check className="h-4 w-4 text-primary" /> : <X className="h-4 w-4" />}{l}</li>)}
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">{t("Rental terms: {deposit} · {notice} days' notice · late fee {pct}% after {grace} days · {booking}.", { deposit: s.terms.deposit ? t("{amount} deposit", { amount: eur(s.terms.deposit) }) : t("no deposit"), notice: s.terms.noticeDays ?? 30, pct: s.terms.lateFeePct, grace: s.terms.graceDays, booking: s.listing.instantBook ? t("instant book on") : t("requests need your OK") })}</p>
            </Card>
          );
        })}
      </div>
      {st.requests.length > 0 && <Applications st={st} />}
      <Card>
        <p className="font-display text-lg font-bold">{t("Account and access")}</p>
        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
          <li>{tj("Signed in as {account}. Only this account can manage these stores.", { account: <b className="text-foreground">{session.me?.email ?? t("this browser (demo)")}</b> })}</li>
          <li>{t("Staff accounts and shared access aren't available yet: one account manages a store today.")}</li>
          <li>{t("Notifications appear under the bell at the top of every page.")} <Link href="/notifications" className="text-primary underline">{t("Open notifications")}</Link></li>
          <li>{tj("The policies makers agree to come from your rental terms above and the {terms}.", { terms: <Link href="/terms" className="text-primary underline">{t("InRaf Terms")}</Link> })}</li>
        </ul>
      </Card>
    </div>
  );
}
