import { ShopChecks } from "@/components/trust-bits";
import { FEATURES, featureOn } from "@/lib/features";
import { useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { Download } from "lucide-react";
import { buildComplianceFeed } from "@/lib/feed";
import { FINCRIME_OS_URL, Shell, PageTitle } from "@/components/shell";
import { Card, Empty, ErrorNote, Field, Notice, Pill, SmallButton, Stat, Tabs, inputCls, toneFor } from "@/components/kit";
import { t, tj, tm, msg } from "@/i18n";
import { LIVE, useStore, eur } from "@/lib/store";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import { caseIsOpen, feeStatus, holderOf } from "@/lib/ops";
import { PLANS, PLAN_IDS, PLAN_PRICE_RANGE, planPrice } from "@/lib/plans";
import { DEFAULT_PRICING, FEE_PCT_RANGE, MIN_FEE_RANGE, monthlyFee, pricingOf } from "@/lib/pricing";
import { ServiceFeeList } from "@/components/service-fee";
import { CaseCard } from "@/components/store-ops";
import { DataRequestsPanel, FreezePanel } from "@/components/admin-compliance";
import { LaunchPanel, LeadsPanel, RevenuePanel } from "@/components/admin-business";
import { MirrorPanel } from "@/components/admin-mirror";
import { ErrorsPanel } from "@/components/admin-errors";
import { AdminMessagesPanel } from "@/pages/messages";
import {
  awaitingVersion, contractStatus, executedVersion, expiresSoon, holderMoney, invoiceStatus, isLowStock, reconcile, shelfBlockReason, shelfLabel, slotsOf,
} from "@/lib/selectors";
import { countryName } from "@/lib/data";
import { daysUntil, downloadBlob, fmtDate, fmtTime, round2, toCsv } from "@/lib/util";
import type { PlanId, State } from "@/lib/types";
import { realState, sampleCounts } from "@/lib/samples";

/** Live: figures count real stores, makers and activity only; the sample stores shown on the site are set aside (src/lib/samples.ts). */
function Overview({ st: all }: { st: State }) {
  const st = LIVE ? realState(all) : all;
  const samples = LIVE ? sampleCounts(all) : null;
  const m = holderMoney(st);
  const occupied = st.tokens.filter((x) => !x.released).length;
  const total = st.shops.reduce((a, s) => a + slotsOf(s), 0);
  const active = st.contracts.filter((c) => contractStatus(c) === "active");
  const count = (k: string) => st.orders.filter((o) => o.payment === k).length;
  const rentDue = round2(st.invoices.filter((i) => ["due", "overdue"].includes(invoiceStatus(i))).reduce((a, i) => a + i.total, 0));
  const overdue = st.invoices.filter((i) => invoiceStatus(i) === "overdue");
  const low = st.listings.filter(isLowStock);
  const exp = st.listings.filter((l) => l.status === "active" && expiresSoon(l));
  const ending = active.filter((c) => daysUntil(executedVersion(c)!.snapshot.terms.end) <= 30);
  const holders = new Set(st.tokens.filter((x) => !x.released).map((x) => x.holderId));
  const owners = new Set(st.shops.filter((s) => s.status === "approved").map((s) => s.ownerName));
  return (
    <div className="space-y-6">
      {samples && samples.shops + samples.makers > 0 && (
        <p className="text-sm text-muted-foreground" data-testid="text-samples-set-aside">
          {t("Real data only. {shops} sample stores, {makers} sample makers and their {contracts} contracts and {sales} sales are shown on the site as examples and are not counted here.", samples)}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("Stores")} value={st.shops.length} sub={t("{pending} pending · {suspended} suspended", { pending: st.shops.filter((s) => s.status === "pending").length, suspended: st.shops.filter((s) => s.status === "suspended").length })} testId="text-stat-stores" />
        <Stat label={t("Active owners / holders")} value={`${owners.size} / ${holders.size}`} />
        <Stat label={t("Shelf occupancy")} value={`${occupied}/${total}`} sub={`${total ? ((occupied / total) * 100).toFixed(1) : 0}%`} />
        <Stat label={t("Active contracts")} value={active.length} sub={t("{count} awaiting", { count: st.contracts.filter((c) => contractStatus(c) === "awaiting").length })} />
        <Stat label={t("Listed products")} value={st.listings.filter((l) => l.status !== "removed").length} sub={t("{onSale} on sale · {units} units", { onSale: st.listings.filter((l) => l.status === "active").length, units: st.listings.reduce((a, l) => a + (l.status === "active" ? l.available : 0), 0) })} />
        <Stat label={t("GMV (captured, net of refunds)")} value={eur(m.gross)} testId="text-stat-gmv" />
        <Stat label={t("InRaf placement fees received")} value={eur(feeTotals(st).paid)} sub={t("{due} due · {scheduled} scheduled", { due: eur(feeTotals(st).due), scheduled: eur(feeTotals(st).scheduled) })} testId="text-stat-fees" />
        <Stat label={t("Online sales commission")} value={eur(m.fees)} sub={t("only when online checkout is on")} />
        <Stat label={t("Shops' share of sales")} value={eur(m.shopShare)} sub={t("kept by stores on share contracts")} />
        <Stat label={t("Payable to holders")} value={eur(round2(m.payable - m.settled))} sub={t("{amount} settled", { amount: eur(m.settled) })} />
        <Stat label={t("Rent due to owners")} value={eur(rentDue)} sub={t("{count} overdue invoice", { count: overdue.length }, "{count} overdue invoices")} />
        <Stat label={t("Transactions")} value={st.orders.length} sub={t("{captured} captured · {pending} pending · {failed} failed · {refunded} refunded", { captured: count("captured"), pending: count("authorized"), failed: count("failed"), refunded: count("refunded") })} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card><p className="font-display font-bold">{t("Low stock")}</p><ul className="mt-2 text-sm">{low.length === 0 ? <li className="text-muted-foreground">{t("None")}</li> : low.map((l) => <li key={l.id}><Link href={`/shelf/${l.tokenId}`} className="underline" data-testid={`link-low-${l.id}`}>{t("{name} — {count} left", { name: l.name, count: l.available })}</Link></li>)}</ul></Card>
        <Card><p className="font-display font-bold">{t("Expiring batches (30 days)")}</p><ul className="mt-2 text-sm">{exp.length === 0 ? <li className="text-muted-foreground">{t("None")}</li> : exp.map((l) => <li key={l.id}>{l.name} — {fmtDate(l.expiry)}</li>)}</ul></Card>
        <Card><p className="font-display font-bold">{t("Overdue rent")}</p><ul className="mt-2 text-sm">{overdue.length === 0 ? <li className="text-muted-foreground">{t("None")}</li> : overdue.map((i) => <li key={i.id}><Link href={`/contracts/${i.contractId}`} className="underline" data-testid={`link-overdue-${i.id}`}>{i.ref} · {tm(i.label)} · {eur(i.total)}</Link></li>)}</ul></Card>
        <Card><p className="font-display font-bold">{t("Contracts ending (30 days)")}</p><ul className="mt-2 text-sm">{ending.length === 0 ? <li className="text-muted-foreground">{t("None")}</li> : ending.map((c) => <li key={c.id}><Link href={`/contracts/${c.id}`} className="underline" data-testid={`link-ending-${c.id}`}>{c.ref} · {fmtDate(executedVersion(c)!.snapshot.terms.end)}</Link></li>)}</ul></Card>
      </div>
    </div>
  );
}

/** InRaf's service fee money: confirmed received, due now (incl. overdue), and scheduled for later months. */
function feeTotals(st: State) {
  const sum = (pred: (f: State["serviceFees"][number]) => boolean) => round2(st.serviceFees.filter(pred).reduce((a, f) => a + f.amount, 0));
  return {
    paid: sum((f) => feeStatus(f) === "paid"),
    due: sum((f) => ["due", "overdue"].includes(feeStatus(f)) && f.dueDate <= new Date().toISOString().slice(0, 10)),
    scheduled: sum((f) => feeStatus(f) === "due" && f.dueDate > new Date().toISOString().slice(0, 10)),
    overdue: st.serviceFees.filter((f) => feeStatus(f) === "overdue").length,
  };
}

/** The Phase 0 revenue model: the settings (applied to new requests only) and every fee invoice. */
/** On/off switches for new modules. Everything starts off on the live site and is switched on after a staging check. */
function Features({ st }: { st: State }) {
  const { act, error, pending } = useAct();
  const stages = [2, 3, 4] as const;
  const stageName = { 2: msg("Stage 2 · Lisbon marketplace"), 3: msg("Stage 3 · Retail intelligence"), 4: msg("Stage 4 · Paid modules") };
  return (
    <div className="space-y-4">
      <Notice>{t("New modules are built switched off. Turn one on only after it has been checked on staging. Switching a module off hides it again straight away, without a deploy, and deletes nothing it recorded.")}</Notice>
      <ErrorNote error={error} />
      {stages.map((n) => (
        <Card key={n} testId={`card-features-stage-${n}`}>
          <p className="font-display text-lg font-bold">{t(stageName[n])}</p>
          <ul className="mt-2 divide-y divide-border">
            {FEATURES.filter((f) => f.stage === n).map((f) => {
              const set = st.features?.[f.key];
              const on = featureOn(st, f.key);
              return (
                <li key={f.key} className="flex flex-wrap items-center gap-3 py-3 text-sm" data-testid={`row-feature-${f.key}`}>
                  <span className="min-w-0 flex-1"><b>{t(f.label)}</b><br /><span className="text-muted-foreground">{t(f.about)}</span>
                    {set && <span className="block text-xs text-muted-foreground">{set.on ? t("Switched on {time} by {who}", { time: fmtTime(set.updatedAt), who: set.updatedBy }) : t("Switched off {time} by {who}", { time: fmtTime(set.updatedAt), who: set.updatedBy })}</span>}</span>
                  <Pill tone={on ? "good" : "mute"}>{on ? t("on") : t("off")}</Pill>
                  <SmallButton tone={on ? "outline" : "solid"} disabled={pending} onClick={() => { if (window.confirm(on ? t("Switch off “{feature}” for everyone on the site?", { feature: t(f.label) }) : t("Switch on “{feature}” for everyone on the site?", { feature: t(f.label) }))) act(() => actions.setFeature(f.key, !on), on ? t("{feature} switched off", { feature: t(f.label) }) : t("{feature} switched on", { feature: t(f.label) })); }} testId={`button-feature-${f.key}`}>{on ? t("Switch off") : t("Switch on")}</SmallButton>
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
    </div>
  );
}

function Pricing({ st }: { st: State }) {
  const { act, error, pending } = useAct();
  const p = pricingOf(st);
  const settings = { feePct: p.feePct, minMonthly: p.minMonthly, firstContractFree: p.firstContractFree, planPrices: Object.fromEntries(PLAN_IDS.map((id) => [id, planPrice(p, id)])) as Record<PlanId, number> };
  const [form, setForm] = useState(settings);
  const [filter, setFilter] = useState("open");
  const tot = feeTotals(st);
  const fees = st.serviceFees.slice().sort((a, b) => Number(!!b.reported && !b.paidAt) - Number(!!a.reported && !a.paidAt) || a.dueDate.localeCompare(b.dueDate))
    .filter((f) => filter === "all" || (filter === "open" ? ["due", "overdue"].includes(feeStatus(f)) : feeStatus(f) === filter));
  const changed = form.feePct !== p.feePct || form.minMonthly !== p.minMonthly || form.firstContractFree !== p.firstContractFree || PLAN_IDS.some((id) => form.planPrices[id] !== planPrice(p, id));
  const signed = st.contracts.filter((c) => c.versions.some((v) => v.status === "executed" || v.status === "superseded"));
  const free = signed.filter((c) => c.versions.some((v) => (v.status === "executed" || v.status === "superseded") && v.snapshot.terms.serviceFee?.waived)).length;
  const paying = signed.filter((c) => c.versions.some((v) => (v.status === "executed" || v.status === "superseded") && v.snapshot.terms.serviceFee && !v.snapshot.terms.serviceFee.waived)).length;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("Fees received")} value={eur(tot.paid)} sub={t("confirmed by the InRaf team")} testId="text-fees-paid" />
        <Stat label={t("Due now")} value={eur(tot.due)} sub={t("{count} overdue", { count: tot.overdue })} />
        <Stat label={t("Scheduled")} value={eur(tot.scheduled)} sub={t("later months of signed rentals")} />
        <Stat label={t("Signed rentals")} value={signed.length} sub={t("{paying} paying a fee · {free} free first rentals", { paying, free })} />
      </div>
      <Card testId="card-pricing-settings">
        <p className="font-display text-lg font-bold">{t("Prices")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t("In euros a month, before VAT. Placement fees change for new requests only: offers already made keep the fee they show. A shop that chose its plan keeps that price until it changes plan.")}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {PLAN_IDS.map((id) => <Field key={id} label={t("Shop plan: {plan}", { plan: t(PLANS[id].name) })}><input type="number" step="1" min={PLAN_PRICE_RANGE[0]} max={PLAN_PRICE_RANGE[1]} value={form.planPrices[id]} onChange={(e) => setForm({ ...form, planPrices: { ...form.planPrices, [id]: Number(e.target.value) } })} className={inputCls} data-testid={`input-plan-${id}`} /></Field>)}
          <Field label={t("Placement fee (% of monthly rent, {min}–{max})", { min: FEE_PCT_RANGE[0], max: FEE_PCT_RANGE[1] })}><input type="number" step="0.5" min={FEE_PCT_RANGE[0]} max={FEE_PCT_RANGE[1]} value={form.feePct} onChange={(e) => setForm({ ...form, feePct: Number(e.target.value) })} className={inputCls} data-testid="input-fee-pct" /></Field>
          <Field label={t("Minimum placement fee (€ a month, {min}–{max})", { min: MIN_FEE_RANGE[0], max: MIN_FEE_RANGE[1] })}><input type="number" step="0.5" min={MIN_FEE_RANGE[0]} max={MIN_FEE_RANGE[1]} value={form.minMonthly} onChange={(e) => setForm({ ...form, minMonthly: Number(e.target.value) })} className={inputCls} data-testid="input-fee-min" /></Field>
          <label className="flex items-center gap-2 self-end rounded-2xl border border-border px-3 py-2.5 text-sm"><input type="checkbox" checked={form.firstContractFree} onChange={(e) => setForm({ ...form, firstContractFree: e.target.checked })} className="h-4 w-4 accent-[hsl(var(--primary))]" data-testid="checkbox-first-free" />{t("Each maker's first rental is free")}</label>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{t("Examples at these settings: rent {r1} → fee {f1}/month · rent {r2} → {f2} · rent {r3} → {f3}.", { r1: eur(40), f1: eur(monthlyFee(40, form.feePct, form.minMonthly)), r2: eur(90), f2: eur(monthlyFee(90, form.feePct, form.minMonthly)), r3: eur(200), f3: eur(monthlyFee(200, form.feePct, form.minMonthly)) })} {p.updatedAt ? t("Last changed {time} by {who}.", { time: fmtTime(p.updatedAt), who: p.updatedBy }) : t("Using the default prices (placement fee {pct}%, minimum {min}).", { pct: DEFAULT_PRICING.feePct, min: eur(DEFAULT_PRICING.minMonthly) })}</p>
        <ErrorNote error={error} />
        <div className="mt-3 flex gap-2">
          <SmallButton tone="solid" disabled={pending || !changed} onClick={() => act(() => actions.setPricing(form), t("Prices saved. They apply to new requests."))} testId="button-save-pricing">{t("Save settings")}</SmallButton>
          {changed && <SmallButton onClick={() => setForm(settings)}>{t("Undo changes")}</SmallButton>}
        </div>
      </Card>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-display text-lg font-bold">{t("Placement fee invoices")}</p>
          <div className="flex items-center gap-2">
            <select value={filter} onChange={(e) => setFilter(e.target.value)} className={inputCls} data-testid="select-fee-filter">{[["open", msg("Due and overdue")], ["paid", msg("Paid")], ["waived", msg("Waived")], ["void", msg("Cancelled")], ["all", msg("All")]].map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select>
            <SmallButton disabled={!st.serviceFees.length} onClick={() => downloadBlob(`inraf-service-fees-${Date.now()}.csv`, toCsv(st.serviceFees.map((f) => ({ ref: f.ref, maker: holderOf(st, f.holderId).name, store: st.shops.find((x) => x.id === f.shopId)?.name ?? "", contract: st.contracts.find((c) => c.id === f.contractId)?.ref ?? "", label: f.label, amount_eur: f.amount, due: f.dueDate, status: feeStatus(f), reported_paid_on: f.reported?.paidOn ?? "", confirmed: f.paidAt ?? "", method: f.method ?? "", reference: f.reference ?? "", waived: f.waived?.reason ?? "" }))), "text/csv")} testId="button-export-fees"><Download className="h-4 w-4" />CSV</SmallButton>
          </div>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{t("Reported payments come first. Confirm a fee once the money is in InRaf's account; waive a month with a reason the maker can see.")}</p>
        <div className="mt-2"><ServiceFeeList st={st} fees={fees} viewer="admin" act={act} pending={pending} showWho /></div>
      </Card>
    </div>
  );
}

function Finance({ st }: { st: State }) {
  const { act, error, pending } = useAct();
  const [view, setView] = useState("orders");
  const [f, setF] = useState({ from: "", to: "", shop: "", token: "", holder: "", q: "", status: "" });
  const [restock, setRestock] = useState<Record<string, boolean>>({});
  const inRange = (at: string) => (!f.from || at.slice(0, 10) >= f.from) && (!f.to || at.slice(0, 10) <= f.to);
  const orders = useMemo(() => st.orders.filter((o) => inRange(o.createdAt) && (!f.shop || o.shopId === f.shop) && (!f.token || o.tokenId === f.token) && (!f.holder || o.holderId === f.holder)
    && (!f.status || o.payment === f.status || o.payout === f.status || (f.status === "refund-requested" && o.refund?.status === "requested"))
    && (!f.q || `${o.ref} ${o.productName} ${o.sku} ${o.simRef}`.toLowerCase().includes(f.q.toLowerCase()))).reverse(),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [st.orders, f]);
  const ledger = useMemo(() => st.ledger.filter((e) => inRange(e.at) && (!f.shop || e.shopId === f.shop) && (!f.token || e.tokenId === f.token) && (!f.holder || e.holderId === f.holder)
    && (!f.q || `${e.id} ${e.type} ${e.memo} ${st.orders.find((o) => o.id === e.orderId)?.ref ?? ""} ${st.listings.find((l) => l.id === e.listingId)?.sku ?? ""}`.toLowerCase().includes(f.q.toLowerCase()))).reverse(),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [st.ledger, f]);
  const rec = reconcile(st);
  const shopName = (id: string) => st.shops.find((s) => s.id === id)?.name ?? id;
  const tokLabel = (id?: string) => { const tk = st.tokens.find((x) => x.id === id); const s = st.shops.find((x) => x.id === tk?.shopId); return tk && s ? shelfLabel(s, tk.slot) : ""; };

  const exportCsv = () => {
    if (view === "ledger") downloadBlob(`inraf-ledger-${Date.now()}.csv`, toCsv(ledger.map((e) => ({ entry: e.id, at: e.at, type: e.type, amount_eur: e.amount, financial: e.financial ? "yes" : "no", order: st.orders.find((o) => o.id === e.orderId)?.ref, invoice: st.invoices.find((i) => i.id === e.invoiceId)?.ref, store: shopName(e.shopId), shelf: tokLabel(e.tokenId), holder: holderOf(st, e.holderId).name, memo: e.memo }))), "text/csv");
    else downloadBlob(`inraf-orders-${Date.now()}.csv`, toCsv(orders.map((o) => ({ order: o.ref, created: o.createdAt, captured: o.capturedAt, settled: o.settledAt, store: shopName(o.shopId), shelf: tokLabel(o.tokenId), holder: holderOf(st, o.holderId).name, product: o.productName, sku: o.sku, qty: o.qty, gross: o.gross, tax: o.tax, fees: round2(o.commission + o.serviceFee), shop_share: o.shopShare ?? 0, net: o.net, payment: o.payment, payout: o.payout, refund: o.refund?.status, sim_ref: o.simRef, customer: o.customerLabel }))), "text/csv");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={view} onChange={setView} options={[{ id: "orders", label: t("Transactions") }, { id: "ledger", label: t("Ledger") }, { id: "rec", label: t("Reconciliation"), count: rec.filter((r) => !r.ok).length }]} />
        <div className="flex flex-wrap gap-2">
          {view !== "rec" && <SmallButton onClick={exportCsv} testId="button-export-csv"><Download className="h-4 w-4" />{t("Export CSV")}</SmallButton>}
          <SmallButton onClick={() => downloadBlob(`inraf-shelf-market-feed-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(buildComplianceFeed(st, { live: LIVE }), null, 2), "application/json")} testId="button-export-feed"><Download className="h-4 w-4" />{t("Compliance feed (JSON)")}</SmallButton>
          {FINCRIME_OS_URL && <a href={FINCRIME_OS_URL} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm font-medium transition hover:border-primary/40" data-testid="link-fincrime-os">{t("Open In-Raf FinCrime OS ↗")}</a>}
        </div>
      </div>
      {view !== "rec" && (
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-7">
          <input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={inputCls} aria-label={t("From date")} data-testid="input-from" />
          <input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={inputCls} aria-label={t("To date")} data-testid="input-to" />
          <select value={f.shop} onChange={(e) => setF({ ...f, shop: e.target.value, token: "" })} className={inputCls} data-testid="select-store"><option value="">{t("All stores")}</option>{st.shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <select value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} className={inputCls} data-testid="select-shelf"><option value="">{t("All shelves")}</option>{st.tokens.filter((x) => !f.shop || x.shopId === f.shop).map((x) => <option key={x.id} value={x.id}>{tokLabel(x.id)}</option>)}</select>
          <select value={f.holder} onChange={(e) => setF({ ...f, holder: e.target.value })} className={inputCls} data-testid="select-holder"><option value="">{t("All holders")}</option>{st.holders.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
          <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={inputCls} data-testid="select-status"><option value="">{t("Any status")}</option>{["authorized", "captured", "failed", "cancelled", "refunded", "pending", "processing", "settled", "reversed", "refund-requested"].map((s) => <option key={s} value={s}>{t(s)}</option>)}</select>
          <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder={t("Search ref, product, SKU")} className={inputCls} data-testid="input-search" />
        </div>
      )}
      <ErrorNote error={error} />
      {view === "orders" && (orders.length === 0 ? <Empty title={t("No matching transactions")} /> : (
        <div className="space-y-2">
          {orders.map((o) => (
            <Card key={o.id} className="py-3" testId={`row-txn-${o.id}`}>
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{o.ref} · {o.qty} × {o.productName} <span className="text-xs text-muted-foreground">({o.sku})</span></p>
                  <p className="text-xs text-muted-foreground">{shopName(o.shopId)} · {tokLabel(o.tokenId)} · {holderOf(st, o.holderId).name} · {tm(o.customerLabel)} · {fmtTime(o.createdAt)} · {o.simRef}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">{t("gross {gross} · tax {tax} · fees {fees}", { gross: eur(o.gross), tax: eur(o.tax), fees: eur(round2(o.commission + o.serviceFee)) })}{o.shopShare ? ` · ${t("shop share {amount}", { amount: eur(o.shopShare) })}` : ""} · {t("net {amount}", { amount: eur(o.net) })}{o.settledAt ? ` · ${t("settled {time}", { time: fmtTime(o.settledAt) })}` : ""}</p>
                </div>
                <Pill tone={toneFor(o.payment)}>{t(o.payment)}</Pill>
                {o.payout !== "none" && <Pill tone={o.payout === "settled" ? "good" : o.payout === "failed" || o.payout === "reversed" ? "bad" : "warn"}>{t("payout {status}", { status: t(o.payout) })}</Pill>}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {(o.payout === "pending" || o.payout === "failed") && o.payment === "captured" && <SmallButton disabled={pending} onClick={() => act(() => actions.requestPayout(o.id, "admin"), t("Payout initiated (simulated)"))} testId={`button-initiate-${o.id}`}>{o.payout === "failed" ? t("Retry payout") : t("Initiate payout")}</SmallButton>}
                {o.payout === "processing" && <>
                  <SmallButton tone="solid" disabled={pending} onClick={() => act(() => actions.confirmPayout(o.id, true), t("Settlement confirmed (simulated provider)"))} testId={`button-settle-${o.id}`}>{t("Simulate provider confirmation")}</SmallButton>
                  <SmallButton tone="danger" disabled={pending} onClick={() => act(() => actions.confirmPayout(o.id, false), t("Payout failed (simulated)"))} testId={`button-fail-${o.id}`}>{t("Simulate provider failure")}</SmallButton>
                </>}
                {o.refund?.status === "requested" && <div className="flex w-full flex-wrap items-center gap-2 rounded-2xl bg-accent/50 p-2 text-sm">
                  <span className="flex-1">{t("Refund request: “{reason}”", { reason: o.refund.reason })}</span>
                  <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={!!restock[o.id]} onChange={(e) => setRestock({ ...restock, [o.id]: e.target.checked })} data-testid={`checkbox-restock-${o.id}`} />{t("Goods returned & usable — restock")}</label>
                  <SmallButton tone="solid" disabled={pending} onClick={() => act(() => actions.decideRefund(o.id, true, !!restock[o.id], ""), t("Full refund approved"))} testId={`button-approve-refund-${o.id}`}>{t("Approve full refund")}</SmallButton>
                  <SmallButton disabled={pending} onClick={() => act(() => actions.decideRefund(o.id, false, false, window.prompt(t("Reason shown to customer")) ?? ""), t("Refund declined"))} testId={`button-reject-refund-${o.id}`}>{t("Decline")}</SmallButton>
                </div>}
              </div>
            </Card>
          ))}
        </div>
      ))}
      {view === "ledger" && (ledger.length === 0 ? <Empty title={t("No matching ledger entries")} /> : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-start text-xs">
            <thead className="bg-muted/60 text-muted-foreground"><tr><th className="p-2">{t("Entry")}</th><th className="p-2">{t("Time")}</th><th className="p-2">{t("Type")}</th><th className="p-2 text-end">EUR</th><th className="p-2">{t("Ref")}</th><th className="p-2">{t("Store / shelf")}</th><th className="p-2">{t("Memo")}</th></tr></thead>
            <tbody>{ledger.map((e) => <tr key={e.id} className="border-t border-border" data-testid={`row-ledger-${e.id}`}><td className="p-2 font-mono">{e.id}</td><td className="p-2">{fmtTime(e.at)}</td><td className="p-2">{e.type}{!e.financial && <span className="text-muted-foreground"> ({t("event")})</span>}</td><td className={`p-2 text-end tabular-nums ${e.amount < 0 ? "text-destructive" : ""}`}>{e.amount.toFixed(2)}</td><td className="p-2">{st.orders.find((o) => o.id === e.orderId)?.ref ?? st.invoices.find((i) => i.id === e.invoiceId)?.ref ?? ""}</td><td className="p-2">{shopName(e.shopId)} {tokLabel(e.tokenId)}</td><td className="p-2">{tm(e.memo)}</td></tr>)}</tbody>
          </table>
          <p className="p-3 text-xs text-muted-foreground">{t("Append-only: entries are never edited; refunds and reversals add new negative entries.")}</p>
        </Card>
      ))}
      {view === "rec" && (
        <Card>
          <p className="text-sm text-muted-foreground">{t("Each captured or refunded order is checked against its ledger entries: gross = tax + platform fees + holder net; one settlement max; stock deducted; refunds offset captures.")}</p>
          <ul className="mt-3 divide-y divide-border text-sm">
            {rec.length === 0 && <li className="py-2 text-muted-foreground">{t("Nothing captured yet.")}</li>}
            {rec.map((r) => <li key={r.orderId} className="flex items-center gap-2 py-2" data-testid={`row-rec-${r.orderId}`}><span className="w-24 font-mono">{r.orderRef}</span><span className="flex-1">{tm(r.note)}</span><Pill tone={r.ok ? "good" : "bad"}>{r.ok ? t("ok") : t("mismatch")}</Pill></li>)}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function Admin() {
  const st = useStore();
  const search = useSearch();
  const [tab, setTab] = useState(new URLSearchParams(search).get("tab") ?? "overview");
  const { act, error, pending } = useAct();
  const awaiting = st.contracts.filter((c) => { const v = awaitingVersion(c); return v && !v.adminApproval && !c.terminatedAt; });
  const refunds = st.orders.filter((o) => o.refund?.status === "requested").length;

  return (
    <Shell title={t("Admin console")} back="/">
      <PageTitle title={t("Admin console")} sub={LIVE ? t("The InRaf team's view of every store, maker, contract and order. Only accounts in ADMIN_EMAILS can act here.") : t("Platform view, derived live from this browser's demo data. Admin actions are simulations, not real permissions.")}>
        <Tabs value={tab} onChange={setTab} options={[
          { id: "overview", label: t("Overview") }, { id: "stores", label: t("Stores"), count: st.shops.filter((s) => s.status === "pending").length },
          { id: "shelves", label: t("Shelves") }, { id: "holders", label: t("Holders") }, { id: "contracts", label: t("Contracts"), count: awaiting.length },
          { id: "operations", label: t("Operations"), count: st.cases.filter((c) => c.status === "escalated" || (c.kind === "incident" && caseIsOpen(c))).length },
          { id: "applications", label: t("Applications"), count: st.requests.filter((r) => r.status === "received").length },
          { id: "pricing", label: t("Pricing & fees"), count: st.serviceFees.filter((f) => f.reported && !f.paidAt && !f.voidedAt && !f.waived).length },
          { id: "finance", label: t("Finance"), count: refunds },
          { id: "revenue", label: t("InRaf income"), count: st.planInvoices.filter((f) => f.reported && !f.paidAt && !f.voidedAt && !f.waived).length }, { id: "launch", label: t("Lisbon launch") }, { id: "leads", label: t("Sign-ups") },
          { id: "features", label: t("Features") },
          ...(LIVE ? [{ id: "data-requests", label: t("Data requests") }, { id: "freezes", label: t("Freezes") }, { id: "messages", label: t("Messages") }, { id: "data-copy", label: t("Data copy") }, { id: "errors", label: t("Errors") }] : []),
          { id: "audit", label: t("Audit") },
        ]} />
      </PageTitle>
      <div className="mx-auto mt-6 max-w-6xl space-y-4">
        <ErrorNote error={error} />
        {tab === "overview" && <Overview st={st} />}

        {tab === "stores" && st.shops.map((s) => (
          <Card key={s.id} className="flex flex-wrap items-center gap-3" testId={`row-store-${s.id}`}>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{s.name} {s.seeded && <span className="text-xs text-muted-foreground">({t("sample")})</span>}{s.legacy && <span className="text-xs text-muted-foreground"> ({t("earlier demo")})</span>}</p>
              <p className="text-xs text-muted-foreground">{s.city}, {t(countryName(s.country))} · {s.registration} · {s.ownerName} · {t("{count} shelf", { count: slotsOf(s) }, "{count} shelves")} · {s.shelf.widthCm}×{s.shelf.heightCm}×{s.shelf.depthCm} cm</p>
              {s.statusNote && <p className="text-xs text-muted-foreground">{tm(s.statusNote)}</p>}
            </div>
            <Pill tone={toneFor(s.status)} testId={`status-store-${s.id}`}>{t(s.status)}</Pill>
            {s.status !== "approved" && <SmallButton tone="solid" disabled={pending} onClick={() => act(() => actions.setShopStatus(s.id, "approved", s.status === "suspended" ? "Reinstated" : "Approved after demo review"), t("Store approved"))} testId={`button-approve-store-${s.id}`}>{s.status === "suspended" ? t("Reinstate") : t("Approve")}</SmallButton>}
            {s.status !== "suspended" && <SmallButton tone="danger" disabled={pending} onClick={() => { const n = window.prompt(t("Suspension reason")); if (n !== null) act(() => actions.setShopStatus(s.id, "suspended", n), t("Store suspended")); }} testId={`button-suspend-store-${s.id}`}>{t("Suspend")}</SmallButton>}
            {!s.seeded && <ShopChecks shop={s} />}
          </Card>
        ))}

        {tab === "shelves" && (st.tokens.length === 0 ? <Empty title={t("No shelves rented")} /> : st.tokens.map((tk) => {
          const s = st.shops.find((x) => x.id === tk.shopId); if (!s) return null;
          const c = st.contracts.find((x) => x.id === tk.contractId);
          const block = shelfBlockReason(st, tk);
          return (
            <Card key={tk.id} className="flex flex-wrap items-center gap-3" testId={`row-shelf-${tk.id}`}>
              <div className="min-w-0 flex-1"><p className="font-medium">{shelfLabel(s, tk.slot)} · {s.name}</p><p className="text-xs text-muted-foreground">{holderOf(st, tk.holderId).name} · {t("{count} live product", { count: st.listings.filter((l) => l.tokenId === tk.id && l.status === "active").length }, "{count} live products")} · {block ? tm(block) : t("selling")}</p></div>
              {c && <Link href={`/contracts/${c.id}`} data-testid={`link-shelf-contract-${tk.id}`}><Pill tone={toneFor(contractStatus(c))}>{c.ref} {t(contractStatus(c))}</Pill></Link>}
              {!tk.released && <SmallButton tone={tk.suspended ? "outline" : "danger"} disabled={pending} onClick={() => act(() => actions.setShelfSuspended(tk.id, !tk.suspended, tk.suspended ? "Reinstated" : (window.prompt(t("Reason")) ?? "")), tk.suspended ? t("Shelf reinstated") : t("Shelf suspended"))} testId={`button-suspend-shelf-${tk.id}`}>{tk.suspended ? t("Reinstate") : t("Suspend")}</SmallButton>}
              <Link href={`/shelf/${tk.id}`} className="text-sm underline" data-testid={`link-shelf-${tk.id}`}>{t("Open")}</Link>
            </Card>
          );
        }))}

        {tab === "holders" && (
          <>
            <Notice tone="mute">{LIVE ? t("No identity documents or bank details are collected; “verification” is a label, not a KYB check. Check businesses yourself before approving.") : t("Demo profiles only. No identity documents or bank details are collected or stored; “verification” is a label, not a check.")}</Notice>
            {st.holders.map((h) => {
              const m = holderMoney(st, h.id);
              const shelves = st.tokens.filter((x) => x.holderId === h.id && !x.released).length;
              return (
                <Card key={h.id} className="flex flex-wrap items-center gap-3" testId={`row-holder-${h.id}`}>
                  <div className="min-w-0 flex-1"><p className="font-medium">{h.name}</p><p className="text-xs text-muted-foreground">{t(h.kind)} · {t(countryName(h.country))} · {LIVE ? t("reg. {number}", { number: h.registration }) : t("reg. (demo) {number}", { number: h.registration })} · {t("bank: not collected in demo")}</p></div>
                  <span className="text-xs text-muted-foreground">{t("{count} shelf", { count: shelves }, "{count} shelves")} · {t("payable {payable} · settled {settled} · rent paid {rent}", { payable: eur(m.payable), settled: eur(m.settled), rent: eur(m.rentPaid) })}</span>
                  <Pill tone={h.verification === "demo-reviewed" ? "good" : "mute"}>{t(h.verification)}</Pill>
                </Card>
              );
            })}
          </>
        )}

        {tab === "contracts" && (st.contracts.length === 0 ? <Empty title={t("No contracts")} /> : st.contracts.slice().reverse().map((c) => {
          const v = c.versions[c.versions.length - 1];
          const aw = awaitingVersion(c);
          return (
            <Link key={c.id} href={`/contracts/${c.id}`} className="flex flex-wrap items-center gap-3 rounded-3xl border border-border p-4 hover:border-primary/40" data-testid={`link-admin-contract-${c.id}`}>
              <div className="min-w-0 flex-1"><p className="font-medium">{c.ref} · {v.snapshot.store.name} · {v.snapshot.shelf.label}</p><p className="text-xs text-muted-foreground">{v.snapshot.holder.name} · v{v.v} {t(v.kind)} · {fmtDate(v.snapshot.terms.start)} → {fmtDate(v.snapshot.terms.end)}</p></div>
              {aw && <Pill tone="warn">{!aw.adminApproval ? t("needs platform approval") : t("awaiting signatures")}</Pill>}
              <Pill tone={toneFor(contractStatus(c))}>{t(contractStatus(c))}</Pill>
            </Link>
          );
        }))}

        {tab === "operations" && (
          <>
            <Notice tone="mute">{t("Store requests and incidents between makers and stores. InRaf steps in on escalations and incidents; everyday requests are handled by the store.")}</Notice>
            {st.cases.length === 0 ? <Empty title={t("No requests or incidents yet")} /> : st.cases.slice().sort((a, b) => Number(b.status === "escalated") - Number(a.status === "escalated") || b.updatedAt.localeCompare(a.updatedAt)).map((c) => <CaseCard key={c.id} st={st} c={c} viewer="admin" viewerName={t("InRaf team")} act={act} pending={pending} defaultOpen={c.status === "escalated"} />)}
          </>
        )}

        {tab === "applications" && (st.requests.length === 0 ? <Empty title={t("No applications yet")} text={t("Applications from the “I have a shop” journey appear here.")} /> : st.requests.slice().reverse().map((r) => (
          <Card key={r.id} testId={`row-application-${r.id}`}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{r.ref} · {r.business.name} <span className="text-xs text-muted-foreground">({r.business.type}, {r.venue})</span></p>
                <p className="text-xs text-muted-foreground">{r.business.address}, {r.business.city}, {countryName(r.business.country)} · {r.business.contact} · {r.business.phone} · {r.business.email} · {fmtTime(r.createdAt)}</p>
                <p className="mt-1 text-xs">{t("Offers:")} <b>{r.offers.join(", ")}</b> · {t("Categories:")} {[...r.categories, ...(r.otherCategory ? [r.otherCategory] : [])].join(", ")}</p>
                {r.spaces.some((a) => a.active) && <p className="text-xs">{t("Space:")} {r.spaces.filter((a) => a.active).map((a) => `${a.label} ${a.units}×${eur(a.price)}`).join(" · ")}{r.airport ? ` · ${[r.airport.terminal && `T ${r.airport.terminal}`, r.airport.zone, r.airport.side, r.airport.departures && t("departures"), r.airport.format].filter(Boolean).join(", ")}` : ""}</p>}
                {r.products.length > 0 && <p className="text-xs">{t("Products:")} {r.products.map((p) => `${p.name} ${p.qty}×${eur(p.price)}`).join(" · ")}</p>}
                {r.surplus.length > 0 && <p className="text-xs">{t("Surplus:")} {r.surplus.map((p) => `${p.name} ${p.qty}×${eur(p.price)} (${t("was {price}", { price: eur(p.originalPrice) })}${p.expiry ? `, ${t("expires {date}", { date: p.expiry })}` : ""}, ${p.storage}, ${p.handover})`).join(" · ")}</p>}
                {r.services.length > 0 && <p className="text-xs">{t("Services:")} {r.services.map((s) => `${s.id} ${t("{amount}/mo", { amount: eur(s.price) })}`).join(" · ")}</p>}
                {r.terms && <p className="text-xs text-muted-foreground">{t("Terms:")} {r.terms}</p>}
                {r.statusNote && <p className="text-xs text-muted-foreground">{t("Note:")} {tm(r.statusNote)}</p>}
              </div>
              <Pill tone={toneFor(r.status)} testId={`status-application-${r.id}`}>{t(r.status)}</Pill>
              {r.shopId && <SmallButton onClick={() => setTab("stores")} testId={`button-application-store-${r.id}`}>{t("Store listing")}</SmallButton>}
              {r.status !== "in-review" && r.status !== "accepted" && <SmallButton disabled={pending} onClick={() => act(() => actions.decideOwnerRequest(r.id, "in-review", ""), t("Marked in review"))} testId={`button-review-application-${r.id}`}>{t("In review")}</SmallButton>}
              {r.status !== "accepted" && <SmallButton tone="solid" disabled={pending} onClick={() => { const n = window.prompt(t("Note for the applicant (optional)")); if (n !== null) act(() => actions.decideOwnerRequest(r.id, "accepted", n), t("Application accepted")); }} testId={`button-accept-application-${r.id}`}>{t("Accept")}</SmallButton>}
              {r.status !== "declined" && <SmallButton tone="danger" disabled={pending} onClick={() => { const n = window.prompt(t("Reason (shown to the applicant)")); if (n !== null) act(() => actions.decideOwnerRequest(r.id, "declined", n), t("Application declined")); }} testId={`button-decline-application-${r.id}`}>{t("Decline")}</SmallButton>}
            </div>
          </Card>
        )))}

        {tab === "pricing" && <Pricing st={st} />}
        {tab === "revenue" && <RevenuePanel st={st} />}
        {tab === "launch" && <LaunchPanel st={st} />}
        {tab === "leads" && <LeadsPanel />}
        {tab === "finance" && <Finance st={st} />}
        {tab === "features" && <Features st={st} />}
        {LIVE && tab === "data-requests" && <DataRequestsPanel />}
        {LIVE && tab === "freezes" && <FreezePanel />}
        {LIVE && tab === "data-copy" && <MirrorPanel />}
        {LIVE && tab === "errors" && <ErrorsPanel />}
        {LIVE && tab === "messages" && <AdminMessagesPanel />}

        {tab === "audit" && (
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[640px] text-start text-xs">
              <thead className="bg-muted/60 text-muted-foreground"><tr><th className="p-2">{t("Time")}</th><th className="p-2">{t("Actor")}</th><th className="p-2">{t("Action")}</th><th className="p-2">{t("Ref")}</th><th className="p-2">{t("Detail")}</th></tr></thead>
              <tbody>{st.audit.slice().reverse().slice(0, 300).map((a) => <tr key={a.id} className="border-t border-border"><td className="p-2">{fmtTime(a.at)}</td><td className="p-2">{a.actor}</td><td className="p-2 font-mono">{a.action}</td><td className="p-2">{a.ref}</td><td className="p-2">{tm(a.detail)}</td></tr>)}</tbody>
            </table>
            <div className="p-3"><SmallButton onClick={() => downloadBlob(`inraf-audit-${Date.now()}.csv`, toCsv(st.audit.map((a) => ({ at: a.at, actor: a.actor, action: a.action, ref: a.ref, detail: a.detail }))), "text/csv")} testId="button-export-audit"><Download className="h-4 w-4" />{t("Export audit CSV")}</SmallButton></div>
          </Card>
        )}
      </div>
    </Shell>
  );
}
