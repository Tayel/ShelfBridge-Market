import { FEATURES, featureOn } from "@/lib/features";
import { useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { Download } from "lucide-react";
import { buildComplianceFeed } from "@/lib/feed";
import { FINCRIME_OS_URL, Shell, PageTitle } from "@/components/shell";
import { Card, Empty, ErrorNote, Field, Notice, Pill, SmallButton, Stat, Tabs, inputCls } from "@/components/kit";
import { LIVE, useStore, usd } from "@/lib/store";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import { caseIsOpen, feeStatus, holderOf } from "@/lib/ops";
import { DEFAULT_PRICING, FEE_PCT_RANGE, MIN_FEE_RANGE, monthlyFee, pricingOf } from "@/lib/pricing";
import { ServiceFeeList } from "@/components/service-fee";
import { CaseCard } from "@/components/store-ops";
import { DataRequestsPanel, FreezePanel } from "@/components/admin-compliance";
import { MirrorPanel } from "@/components/admin-mirror";
import { ErrorsPanel } from "@/components/admin-errors";
import { AdminMessagesPanel } from "@/pages/messages";
import {
  awaitingVersion, contractStatus, executedVersion, expiresSoon, holderMoney, invoiceStatus, isLowStock, reconcile, shelfBlockReason, shelfLabel, slotsOf,
} from "@/lib/selectors";
import { countryName } from "@/lib/data";
import { daysUntil, downloadBlob, fmtDate, fmtTime, round2, toCsv } from "@/lib/util";
import type { State } from "@/lib/types";

function Overview({ st }: { st: State }) {
  const m = holderMoney(st);
  const occupied = st.tokens.filter((t) => !t.released).length;
  const total = st.shops.reduce((a, s) => a + slotsOf(s), 0);
  const active = st.contracts.filter((c) => contractStatus(c) === "active");
  const count = (k: string) => st.orders.filter((o) => o.payment === k).length;
  const rentDue = round2(st.invoices.filter((i) => ["due", "overdue"].includes(invoiceStatus(i))).reduce((a, i) => a + i.total, 0));
  const overdue = st.invoices.filter((i) => invoiceStatus(i) === "overdue");
  const low = st.listings.filter(isLowStock);
  const exp = st.listings.filter((l) => l.status === "active" && expiresSoon(l));
  const ending = active.filter((c) => daysUntil(executedVersion(c)!.snapshot.terms.end) <= 30);
  const holders = new Set(st.tokens.filter((t) => !t.released).map((t) => t.holderId));
  const owners = new Set(st.shops.filter((s) => s.status === "approved").map((s) => s.ownerName));
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Stores" value={st.shops.length} sub={`${st.shops.filter((s) => s.status === "pending").length} pending · ${st.shops.filter((s) => s.status === "suspended").length} suspended`} testId="text-stat-stores" />
        <Stat label="Active owners / holders" value={`${owners.size} / ${holders.size}`} />
        <Stat label="Shelf occupancy" value={`${occupied}/${total}`} sub={`${total ? ((occupied / total) * 100).toFixed(1) : 0}%`} />
        <Stat label="Active contracts" value={active.length} sub={`${st.contracts.filter((c) => contractStatus(c) === "awaiting").length} awaiting`} />
        <Stat label="Listed products" value={st.listings.filter((l) => l.status !== "removed").length} sub={`${st.listings.filter((l) => l.status === "active").length} on sale · ${st.listings.reduce((a, l) => a + (l.status === "active" ? l.available : 0), 0)} units`} />
        <Stat label="GMV (captured, net of refunds)" value={usd(m.gross)} testId="text-stat-gmv" />
        <Stat label="InRaf service fees received" value={usd(feeTotals(st).paid)} sub={`${usd(feeTotals(st).due)} due · ${usd(feeTotals(st).scheduled)} scheduled`} testId="text-stat-fees" />
        <Stat label="Online sales commission" value={usd(m.fees)} sub="only when online checkout is on" />
        <Stat label="Shops' share of sales" value={usd(m.shopShare)} sub="kept by stores on share contracts" />
        <Stat label="Payable to holders" value={usd(round2(m.payable - m.settled))} sub={`${usd(m.settled)} settled`} />
        <Stat label="Rent due to owners" value={usd(rentDue)} sub={`${overdue.length} overdue invoices`} />
        <Stat label="Transactions" value={st.orders.length} sub={`${count("captured")} captured · ${count("authorized")} pending · ${count("failed")} failed · ${count("refunded")} refunded`} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card><p className="font-display font-bold">Low stock</p><ul className="mt-2 text-sm">{low.length === 0 ? <li className="text-muted-foreground">None</li> : low.map((l) => <li key={l.id}><Link href={`/shelf/${l.tokenId}`} className="underline" data-testid={`link-low-${l.id}`}>{l.name} — {l.available} left</Link></li>)}</ul></Card>
        <Card><p className="font-display font-bold">Expiring batches (30 days)</p><ul className="mt-2 text-sm">{exp.length === 0 ? <li className="text-muted-foreground">None</li> : exp.map((l) => <li key={l.id}>{l.name} — {fmtDate(l.expiry)}</li>)}</ul></Card>
        <Card><p className="font-display font-bold">Overdue rent</p><ul className="mt-2 text-sm">{overdue.length === 0 ? <li className="text-muted-foreground">None</li> : overdue.map((i) => <li key={i.id}><Link href={`/contracts/${i.contractId}`} className="underline" data-testid={`link-overdue-${i.id}`}>{i.ref} · {i.label} · {usd(i.total)}</Link></li>)}</ul></Card>
        <Card><p className="font-display font-bold">Contracts ending (30 days)</p><ul className="mt-2 text-sm">{ending.length === 0 ? <li className="text-muted-foreground">None</li> : ending.map((c) => <li key={c.id}><Link href={`/contracts/${c.id}`} className="underline" data-testid={`link-ending-${c.id}`}>{c.ref} · {fmtDate(executedVersion(c)!.snapshot.terms.end)}</Link></li>)}</ul></Card>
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
  const stageName = { 2: "Stage 2 · Lisbon marketplace", 3: "Stage 3 · Retail intelligence", 4: "Stage 4 · Paid modules" };
  return (
    <div className="space-y-4">
      <Notice>New modules are built switched off. Turn one on only after it has been checked on staging. Switching a module off hides it again straight away, without a deploy, and deletes nothing it recorded.</Notice>
      <ErrorNote error={error} />
      {stages.map((n) => (
        <Card key={n} testId={`card-features-stage-${n}`}>
          <p className="font-display text-lg font-bold">{stageName[n]}</p>
          <ul className="mt-2 divide-y divide-border">
            {FEATURES.filter((f) => f.stage === n).map((f) => {
              const set = st.features?.[f.key];
              const on = featureOn(st, f.key);
              return (
                <li key={f.key} className="flex flex-wrap items-center gap-3 py-3 text-sm" data-testid={`row-feature-${f.key}`}>
                  <span className="min-w-0 flex-1"><b>{f.label}</b><br /><span className="text-muted-foreground">{f.about}</span>
                    {set && <span className="block text-xs text-muted-foreground">Switched {set.on ? "on" : "off"} {fmtTime(set.updatedAt)} by {set.updatedBy}</span>}</span>
                  <Pill tone={on ? "good" : "mute"}>{on ? "on" : "off"}</Pill>
                  <SmallButton tone={on ? "outline" : "solid"} disabled={pending} onClick={() => { if (window.confirm(`${on ? "Switch off" : "Switch on"} “${f.label}” for everyone on the site?`)) act(() => actions.setFeature(f.key, !on), `${f.label} switched ${on ? "off" : "on"}`); }} testId={`button-feature-${f.key}`}>{on ? "Switch off" : "Switch on"}</SmallButton>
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
  const [form, setForm] = useState({ feePct: p.feePct, minMonthly: p.minMonthly, firstContractFree: p.firstContractFree });
  const [filter, setFilter] = useState("open");
  const t = feeTotals(st);
  const fees = st.serviceFees.slice().sort((a, b) => Number(!!b.reported && !b.paidAt) - Number(!!a.reported && !a.paidAt) || a.dueDate.localeCompare(b.dueDate))
    .filter((f) => filter === "all" || (filter === "open" ? ["due", "overdue"].includes(feeStatus(f)) : feeStatus(f) === filter));
  const changed = form.feePct !== p.feePct || form.minMonthly !== p.minMonthly || form.firstContractFree !== p.firstContractFree;
  const signed = st.contracts.filter((c) => c.versions.some((v) => v.status === "executed" || v.status === "superseded"));
  const free = signed.filter((c) => c.versions.some((v) => (v.status === "executed" || v.status === "superseded") && v.snapshot.terms.serviceFee?.waived)).length;
  const paying = signed.filter((c) => c.versions.some((v) => (v.status === "executed" || v.status === "superseded") && v.snapshot.terms.serviceFee && !v.snapshot.terms.serviceFee.waived)).length;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Fees received" value={usd(t.paid)} sub="confirmed by the InRaf team" testId="text-fees-paid" />
        <Stat label="Due now" value={usd(t.due)} sub={`${t.overdue} overdue`} />
        <Stat label="Scheduled" value={usd(t.scheduled)} sub="later months of signed rentals" />
        <Stat label="Signed rentals" value={signed.length} sub={`${paying} paying a fee · ${free} free first rentals`} />
      </div>
      <Card testId="card-pricing-settings">
        <p className="font-display text-lg font-bold">Service fee settings</p>
        <p className="mt-1 text-sm text-muted-foreground">Shops always list free. Makers pay InRaf a monthly fee on each signed rental. Changes apply to <b>new requests only</b>; offers already made keep the fee they show. Amounts in USD (USD 6 ≈ EUR 5).</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Field label={`Fee (% of monthly rent, ${FEE_PCT_RANGE[0]}–${FEE_PCT_RANGE[1]})`}><input type="number" step="0.5" min={FEE_PCT_RANGE[0]} max={FEE_PCT_RANGE[1]} value={form.feePct} onChange={(e) => setForm({ ...form, feePct: Number(e.target.value) })} className={inputCls} data-testid="input-fee-pct" /></Field>
          <Field label={`Minimum a month (USD, ${MIN_FEE_RANGE[0]}–${MIN_FEE_RANGE[1]})`}><input type="number" step="0.5" min={MIN_FEE_RANGE[0]} max={MIN_FEE_RANGE[1]} value={form.minMonthly} onChange={(e) => setForm({ ...form, minMonthly: Number(e.target.value) })} className={inputCls} data-testid="input-fee-min" /></Field>
          <label className="flex items-center gap-2 self-end rounded-2xl border border-border px-3 py-2.5 text-sm"><input type="checkbox" checked={form.firstContractFree} onChange={(e) => setForm({ ...form, firstContractFree: e.target.checked })} className="h-4 w-4 accent-[hsl(var(--primary))]" data-testid="checkbox-first-free" />Each maker's first rental is free</label>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Examples at these settings: rent {usd(40)} → fee {usd(monthlyFee(40, form.feePct, form.minMonthly))}/month · rent {usd(90)} → {usd(monthlyFee(90, form.feePct, form.minMonthly))} · rent {usd(200)} → {usd(monthlyFee(200, form.feePct, form.minMonthly))}. {p.updatedAt ? `Last changed ${fmtTime(p.updatedAt)} by ${p.updatedBy}.` : `Using the defaults (${DEFAULT_PRICING.feePct}%, minimum ${usd(DEFAULT_PRICING.minMonthly)}, first rental free).`}</p>
        <ErrorNote error={error} />
        <div className="mt-3 flex gap-2">
          <SmallButton tone="solid" disabled={pending || !changed} onClick={() => act(() => actions.setPricing(form), "Fee settings saved. They apply to new requests.")} testId="button-save-pricing">Save settings</SmallButton>
          {changed && <SmallButton onClick={() => setForm({ feePct: p.feePct, minMonthly: p.minMonthly, firstContractFree: p.firstContractFree })}>Undo changes</SmallButton>}
        </div>
      </Card>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-display text-lg font-bold">Fee invoices</p>
          <div className="flex items-center gap-2">
            <select value={filter} onChange={(e) => setFilter(e.target.value)} className={inputCls} data-testid="select-fee-filter">{[["open", "Due and overdue"], ["paid", "Paid"], ["waived", "Waived"], ["void", "Cancelled"], ["all", "All"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <SmallButton disabled={!st.serviceFees.length} onClick={() => downloadBlob(`inraf-service-fees-${Date.now()}.csv`, toCsv(st.serviceFees.map((f) => ({ ref: f.ref, maker: holderOf(st, f.holderId).name, store: st.shops.find((x) => x.id === f.shopId)?.name ?? "", contract: st.contracts.find((c) => c.id === f.contractId)?.ref ?? "", label: f.label, amount_usd: f.amount, due: f.dueDate, status: feeStatus(f), reported_paid_on: f.reported?.paidOn ?? "", confirmed: f.paidAt ?? "", method: f.method ?? "", reference: f.reference ?? "", waived: f.waived?.reason ?? "" }))), "text/csv")} testId="button-export-fees"><Download className="h-4 w-4" />CSV</SmallButton>
          </div>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Reported payments come first. Confirm a fee once the money is in InRaf's account; waive a month with a reason the maker can see.</p>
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
  const tokLabel = (id?: string) => { const t = st.tokens.find((x) => x.id === id); const s = st.shops.find((x) => x.id === t?.shopId); return t && s ? shelfLabel(s, t.slot) : ""; };

  const exportCsv = () => {
    if (view === "ledger") downloadBlob(`inraf-ledger-${Date.now()}.csv`, toCsv(ledger.map((e) => ({ entry: e.id, at: e.at, type: e.type, amount_usd: e.amount, financial: e.financial ? "yes" : "no", order: st.orders.find((o) => o.id === e.orderId)?.ref, invoice: st.invoices.find((i) => i.id === e.invoiceId)?.ref, store: shopName(e.shopId), shelf: tokLabel(e.tokenId), holder: holderOf(st, e.holderId).name, memo: e.memo }))), "text/csv");
    else downloadBlob(`inraf-orders-${Date.now()}.csv`, toCsv(orders.map((o) => ({ order: o.ref, created: o.createdAt, captured: o.capturedAt, settled: o.settledAt, store: shopName(o.shopId), shelf: tokLabel(o.tokenId), holder: holderOf(st, o.holderId).name, product: o.productName, sku: o.sku, qty: o.qty, gross: o.gross, tax: o.tax, fees: round2(o.commission + o.serviceFee), shop_share: o.shopShare ?? 0, net: o.net, payment: o.payment, payout: o.payout, refund: o.refund?.status, sim_ref: o.simRef, customer: o.customerLabel }))), "text/csv");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={view} onChange={setView} options={[{ id: "orders", label: "Transactions" }, { id: "ledger", label: "Ledger" }, { id: "rec", label: "Reconciliation", count: rec.filter((r) => !r.ok).length }]} />
        <div className="flex flex-wrap gap-2">
          {view !== "rec" && <SmallButton onClick={exportCsv} testId="button-export-csv"><Download className="h-4 w-4" />Export CSV</SmallButton>}
          <SmallButton onClick={() => downloadBlob(`inraf-shelf-market-feed-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(buildComplianceFeed(st), null, 2), "application/json")} testId="button-export-feed"><Download className="h-4 w-4" />Compliance feed (JSON)</SmallButton>
          {FINCRIME_OS_URL && <a href={FINCRIME_OS_URL} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm font-medium transition hover:border-primary/40" data-testid="link-fincrime-os">Open In-Raf FinCrime OS ↗</a>}
        </div>
      </div>
      {view !== "rec" && (
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-7">
          <input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={inputCls} aria-label="From date" data-testid="input-from" />
          <input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={inputCls} aria-label="To date" data-testid="input-to" />
          <select value={f.shop} onChange={(e) => setF({ ...f, shop: e.target.value, token: "" })} className={inputCls} data-testid="select-store"><option value="">All stores</option>{st.shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <select value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} className={inputCls} data-testid="select-shelf"><option value="">All shelves</option>{st.tokens.filter((t) => !f.shop || t.shopId === f.shop).map((t) => <option key={t.id} value={t.id}>{tokLabel(t.id)}</option>)}</select>
          <select value={f.holder} onChange={(e) => setF({ ...f, holder: e.target.value })} className={inputCls} data-testid="select-holder"><option value="">All holders</option>{st.holders.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
          <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={inputCls} data-testid="select-status"><option value="">Any status</option>{["authorized", "captured", "failed", "cancelled", "refunded", "pending", "processing", "settled", "reversed", "refund-requested"].map((s) => <option key={s} value={s}>{s}</option>)}</select>
          <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Search ref, product, SKU" className={inputCls} data-testid="input-search" />
        </div>
      )}
      <ErrorNote error={error} />
      {view === "orders" && (orders.length === 0 ? <Empty title="No matching transactions" /> : (
        <div className="space-y-2">
          {orders.map((o) => (
            <Card key={o.id} className="py-3" testId={`row-txn-${o.id}`}>
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{o.ref} · {o.qty} × {o.productName} <span className="text-xs text-muted-foreground">({o.sku})</span></p>
                  <p className="text-xs text-muted-foreground">{shopName(o.shopId)} · {tokLabel(o.tokenId)} · {holderOf(st, o.holderId).name} · {o.customerLabel} · {fmtTime(o.createdAt)} · {o.simRef}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">gross {usd(o.gross)} · tax {usd(o.tax)} · fees {usd(round2(o.commission + o.serviceFee))}{o.shopShare ? ` · shop share ${usd(o.shopShare)}` : ""} · net {usd(o.net)}{o.settledAt ? ` · settled ${fmtTime(o.settledAt)}` : ""}</p>
                </div>
                <Pill>{o.payment}</Pill>
                {o.payout !== "none" && <Pill tone={o.payout === "settled" ? "good" : o.payout === "failed" || o.payout === "reversed" ? "bad" : "warn"}>payout {o.payout}</Pill>}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {(o.payout === "pending" || o.payout === "failed") && o.payment === "captured" && <SmallButton disabled={pending} onClick={() => act(() => actions.requestPayout(o.id, "admin"), "Payout initiated (simulated)")} testId={`button-initiate-${o.id}`}>{o.payout === "failed" ? "Retry payout" : "Initiate payout"}</SmallButton>}
                {o.payout === "processing" && <>
                  <SmallButton tone="solid" disabled={pending} onClick={() => act(() => actions.confirmPayout(o.id, true), "Settlement confirmed (simulated provider)")} testId={`button-settle-${o.id}`}>Simulate provider confirmation</SmallButton>
                  <SmallButton tone="danger" disabled={pending} onClick={() => act(() => actions.confirmPayout(o.id, false), "Payout failed (simulated)")} testId={`button-fail-${o.id}`}>Simulate provider failure</SmallButton>
                </>}
                {o.refund?.status === "requested" && <div className="flex w-full flex-wrap items-center gap-2 rounded-2xl bg-accent/50 p-2 text-sm">
                  <span className="flex-1">Refund request: “{o.refund.reason}”</span>
                  <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={!!restock[o.id]} onChange={(e) => setRestock({ ...restock, [o.id]: e.target.checked })} data-testid={`checkbox-restock-${o.id}`} />Goods returned & usable — restock</label>
                  <SmallButton tone="solid" disabled={pending} onClick={() => act(() => actions.decideRefund(o.id, true, !!restock[o.id], ""), "Full refund approved")} testId={`button-approve-refund-${o.id}`}>Approve full refund</SmallButton>
                  <SmallButton disabled={pending} onClick={() => act(() => actions.decideRefund(o.id, false, false, window.prompt("Reason shown to customer") ?? ""), "Refund declined")} testId={`button-reject-refund-${o.id}`}>Decline</SmallButton>
                </div>}
              </div>
            </Card>
          ))}
        </div>
      ))}
      {view === "ledger" && (ledger.length === 0 ? <Empty title="No matching ledger entries" /> : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="bg-muted/60 text-muted-foreground"><tr><th className="p-2">Entry</th><th className="p-2">Time</th><th className="p-2">Type</th><th className="p-2 text-right">USD</th><th className="p-2">Ref</th><th className="p-2">Store / shelf</th><th className="p-2">Memo</th></tr></thead>
            <tbody>{ledger.map((e) => <tr key={e.id} className="border-t border-border" data-testid={`row-ledger-${e.id}`}><td className="p-2 font-mono">{e.id}</td><td className="p-2">{fmtTime(e.at)}</td><td className="p-2">{e.type}{!e.financial && <span className="text-muted-foreground"> (event)</span>}</td><td className={`p-2 text-right tabular-nums ${e.amount < 0 ? "text-destructive" : ""}`}>{e.amount.toFixed(2)}</td><td className="p-2">{st.orders.find((o) => o.id === e.orderId)?.ref ?? st.invoices.find((i) => i.id === e.invoiceId)?.ref ?? ""}</td><td className="p-2">{shopName(e.shopId)} {tokLabel(e.tokenId)}</td><td className="p-2">{e.memo}</td></tr>)}</tbody>
          </table>
          <p className="p-3 text-xs text-muted-foreground">Append-only: entries are never edited; refunds and reversals add new negative entries.</p>
        </Card>
      ))}
      {view === "rec" && (
        <Card>
          <p className="text-sm text-muted-foreground">Each captured or refunded order is checked against its ledger entries: gross = tax + platform fees + holder net; one settlement max; stock deducted; refunds offset captures.</p>
          <ul className="mt-3 divide-y divide-border text-sm">
            {rec.length === 0 && <li className="py-2 text-muted-foreground">Nothing captured yet.</li>}
            {rec.map((r) => <li key={r.orderId} className="flex items-center gap-2 py-2" data-testid={`row-rec-${r.orderId}`}><span className="w-24 font-mono">{r.orderRef}</span><span className="flex-1">{r.note}</span><Pill tone={r.ok ? "good" : "bad"}>{r.ok ? "ok" : "mismatch"}</Pill></li>)}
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
    <Shell title="Admin console" back="/">
      <PageTitle title="Admin console" sub={LIVE ? "The InRaf team's view of every store, maker, contract and order. Only accounts in ADMIN_EMAILS can act here." : "Platform view, derived live from this browser's demo data. Admin actions are simulations, not real permissions."}>
        <Tabs value={tab} onChange={setTab} options={[
          { id: "overview", label: "Overview" }, { id: "stores", label: "Stores", count: st.shops.filter((s) => s.status === "pending").length },
          { id: "shelves", label: "Shelves" }, { id: "holders", label: "Holders" }, { id: "contracts", label: "Contracts", count: awaiting.length },
          { id: "operations", label: "Operations", count: st.cases.filter((c) => c.status === "escalated" || (c.kind === "incident" && caseIsOpen(c))).length },
          { id: "applications", label: "Applications", count: st.requests.filter((r) => r.status === "received").length },
          { id: "pricing", label: "Pricing & fees", count: st.serviceFees.filter((f) => f.reported && !f.paidAt && !f.voidedAt && !f.waived).length },
          { id: "finance", label: "Finance", count: refunds },
          { id: "features", label: "Features" },
          ...(LIVE ? [{ id: "data-requests", label: "Data requests" }, { id: "freezes", label: "Freezes" }, { id: "messages", label: "Messages" }, { id: "data-copy", label: "Data copy" }, { id: "errors", label: "Errors" }] : []),
          { id: "audit", label: "Audit" },
        ]} />
      </PageTitle>
      <div className="mx-auto mt-6 max-w-6xl space-y-4">
        <ErrorNote error={error} />
        {tab === "overview" && <Overview st={st} />}

        {tab === "stores" && st.shops.map((s) => (
          <Card key={s.id} className="flex flex-wrap items-center gap-3" testId={`row-store-${s.id}`}>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{s.name} {s.seeded && <span className="text-xs text-muted-foreground">(sample)</span>}{s.legacy && <span className="text-xs text-muted-foreground"> (earlier demo)</span>}</p>
              <p className="text-xs text-muted-foreground">{s.city}, {countryName(s.country)} · {s.registration} · {s.ownerName} · {slotsOf(s)} shelves · {s.shelf.widthCm}×{s.shelf.heightCm}×{s.shelf.depthCm} cm</p>
              {s.statusNote && <p className="text-xs text-muted-foreground">{s.statusNote}</p>}
            </div>
            <Pill testId={`status-store-${s.id}`}>{s.status}</Pill>
            {s.status !== "approved" && <SmallButton tone="solid" disabled={pending} onClick={() => act(() => actions.setShopStatus(s.id, "approved", s.status === "suspended" ? "Reinstated" : "Approved after demo review"), "Store approved")} testId={`button-approve-store-${s.id}`}>{s.status === "suspended" ? "Reinstate" : "Approve"}</SmallButton>}
            {s.status !== "suspended" && <SmallButton tone="danger" disabled={pending} onClick={() => { const n = window.prompt("Suspension reason"); if (n !== null) act(() => actions.setShopStatus(s.id, "suspended", n), "Store suspended"); }} testId={`button-suspend-store-${s.id}`}>Suspend</SmallButton>}
          </Card>
        ))}

        {tab === "shelves" && (st.tokens.length === 0 ? <Empty title="No shelves rented" /> : st.tokens.map((t) => {
          const s = st.shops.find((x) => x.id === t.shopId); if (!s) return null;
          const c = st.contracts.find((x) => x.id === t.contractId);
          const block = shelfBlockReason(st, t);
          return (
            <Card key={t.id} className="flex flex-wrap items-center gap-3" testId={`row-shelf-${t.id}`}>
              <div className="min-w-0 flex-1"><p className="font-medium">{shelfLabel(s, t.slot)} · {s.name}</p><p className="text-xs text-muted-foreground">{holderOf(st, t.holderId).name} · {st.listings.filter((l) => l.tokenId === t.id && l.status === "active").length} live products · {block ?? "selling"}</p></div>
              {c && <Link href={`/contracts/${c.id}`} data-testid={`link-shelf-contract-${t.id}`}><Pill>{c.ref} {contractStatus(c)}</Pill></Link>}
              {!t.released && <SmallButton tone={t.suspended ? "outline" : "danger"} disabled={pending} onClick={() => act(() => actions.setShelfSuspended(t.id, !t.suspended, t.suspended ? "Reinstated" : (window.prompt("Reason") ?? "")), t.suspended ? "Shelf reinstated" : "Shelf suspended")} testId={`button-suspend-shelf-${t.id}`}>{t.suspended ? "Reinstate" : "Suspend"}</SmallButton>}
              <Link href={`/shelf/${t.id}`} className="text-sm underline" data-testid={`link-shelf-${t.id}`}>Open</Link>
            </Card>
          );
        }))}

        {tab === "holders" && (
          <>
            <Notice tone="mute">{LIVE ? "No identity documents or bank details are collected; “verification” is a label, not a KYB check. Check businesses yourself before approving." : "Demo profiles only. No identity documents or bank details are collected or stored; “verification” is a label, not a check."}</Notice>
            {st.holders.map((h) => {
              const m = holderMoney(st, h.id);
              const shelves = st.tokens.filter((t) => t.holderId === h.id && !t.released).length;
              return (
                <Card key={h.id} className="flex flex-wrap items-center gap-3" testId={`row-holder-${h.id}`}>
                  <div className="min-w-0 flex-1"><p className="font-medium">{h.name}</p><p className="text-xs text-muted-foreground">{h.kind} · {countryName(h.country)} · reg.{LIVE ? "" : " (demo)"} {h.registration} · bank: not collected in demo</p></div>
                  <span className="text-xs text-muted-foreground">{shelves} shelves · payable {usd(m.payable)} · settled {usd(m.settled)} · rent paid {usd(m.rentPaid)}</span>
                  <Pill tone={h.verification === "demo-reviewed" ? "good" : "mute"}>{h.verification}</Pill>
                </Card>
              );
            })}
          </>
        )}

        {tab === "contracts" && (st.contracts.length === 0 ? <Empty title="No contracts" /> : st.contracts.slice().reverse().map((c) => {
          const v = c.versions[c.versions.length - 1];
          const aw = awaitingVersion(c);
          return (
            <Link key={c.id} href={`/contracts/${c.id}`} className="flex flex-wrap items-center gap-3 rounded-3xl border border-border p-4 hover:border-primary/40" data-testid={`link-admin-contract-${c.id}`}>
              <div className="min-w-0 flex-1"><p className="font-medium">{c.ref} · {v.snapshot.store.name} · {v.snapshot.shelf.label}</p><p className="text-xs text-muted-foreground">{v.snapshot.holder.name} · v{v.v} {v.kind} · {fmtDate(v.snapshot.terms.start)} → {fmtDate(v.snapshot.terms.end)}</p></div>
              {aw && <Pill tone="warn">{!aw.adminApproval ? "needs platform approval" : "awaiting signatures"}</Pill>}
              <Pill>{contractStatus(c)}</Pill>
            </Link>
          );
        }))}

        {tab === "operations" && (
          <>
            <Notice tone="mute">Store requests and incidents between makers and stores. InRaf steps in on escalations and incidents; everyday requests are handled by the store.</Notice>
            {st.cases.length === 0 ? <Empty title="No requests or incidents yet" /> : st.cases.slice().sort((a, b) => Number(b.status === "escalated") - Number(a.status === "escalated") || b.updatedAt.localeCompare(a.updatedAt)).map((c) => <CaseCard key={c.id} st={st} c={c} viewer="admin" viewerName="InRaf team" act={act} pending={pending} defaultOpen={c.status === "escalated"} />)}
          </>
        )}

        {tab === "applications" && (st.requests.length === 0 ? <Empty title="No applications yet" text="Applications from the “I have a shop” journey appear here." /> : st.requests.slice().reverse().map((r) => (
          <Card key={r.id} testId={`row-application-${r.id}`}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{r.ref} · {r.business.name} <span className="text-xs text-muted-foreground">({r.business.type}, {r.venue})</span></p>
                <p className="text-xs text-muted-foreground">{r.business.address}, {r.business.city}, {countryName(r.business.country)} · {r.business.contact} · {r.business.phone} · {r.business.email} · {fmtTime(r.createdAt)}</p>
                <p className="mt-1 text-xs">Offers: <b>{r.offers.join(", ")}</b> · Categories: {[...r.categories, ...(r.otherCategory ? [r.otherCategory] : [])].join(", ")}</p>
                {r.spaces.some((a) => a.active) && <p className="text-xs">Space: {r.spaces.filter((a) => a.active).map((a) => `${a.label} ${a.units}×${usd(a.price)}`).join(" · ")}{r.airport ? ` · ${[r.airport.terminal && `T ${r.airport.terminal}`, r.airport.zone, r.airport.side, r.airport.departures && "departures", r.airport.format].filter(Boolean).join(", ")}` : ""}</p>}
                {r.products.length > 0 && <p className="text-xs">Products: {r.products.map((p) => `${p.name} ${p.qty}×${usd(p.price)}`).join(" · ")}</p>}
                {r.surplus.length > 0 && <p className="text-xs">Surplus: {r.surplus.map((p) => `${p.name} ${p.qty}×${usd(p.price)} (was ${usd(p.originalPrice)}${p.expiry ? `, expires ${p.expiry}` : ""}, ${p.storage}, ${p.handover})`).join(" · ")}</p>}
                {r.services.length > 0 && <p className="text-xs">Services: {r.services.map((s) => `${s.id} ${usd(s.price)}/mo`).join(" · ")}</p>}
                {r.terms && <p className="text-xs text-muted-foreground">Terms: {r.terms}</p>}
                {r.statusNote && <p className="text-xs text-muted-foreground">Note: {r.statusNote}</p>}
              </div>
              <Pill testId={`status-application-${r.id}`}>{r.status}</Pill>
              {r.shopId && <SmallButton onClick={() => setTab("stores")} testId={`button-application-store-${r.id}`}>Store listing</SmallButton>}
              {r.status !== "in-review" && r.status !== "accepted" && <SmallButton disabled={pending} onClick={() => act(() => actions.decideOwnerRequest(r.id, "in-review", ""), "Marked in review")} testId={`button-review-application-${r.id}`}>In review</SmallButton>}
              {r.status !== "accepted" && <SmallButton tone="solid" disabled={pending} onClick={() => { const n = window.prompt("Note for the applicant (optional)"); if (n !== null) act(() => actions.decideOwnerRequest(r.id, "accepted", n), "Application accepted"); }} testId={`button-accept-application-${r.id}`}>Accept</SmallButton>}
              {r.status !== "declined" && <SmallButton tone="danger" disabled={pending} onClick={() => { const n = window.prompt("Reason (shown to the applicant)"); if (n !== null) act(() => actions.decideOwnerRequest(r.id, "declined", n), "Application declined"); }} testId={`button-decline-application-${r.id}`}>Decline</SmallButton>}
            </div>
          </Card>
        )))}

        {tab === "pricing" && <Pricing st={st} />}
        {tab === "finance" && <Finance st={st} />}
        {tab === "features" && <Features st={st} />}
        {LIVE && tab === "data-requests" && <DataRequestsPanel />}
        {LIVE && tab === "freezes" && <FreezePanel />}
        {LIVE && tab === "data-copy" && <MirrorPanel />}
        {LIVE && tab === "errors" && <ErrorsPanel />}
        {LIVE && tab === "messages" && <AdminMessagesPanel />}

        {tab === "audit" && (
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="bg-muted/60 text-muted-foreground"><tr><th className="p-2">Time</th><th className="p-2">Actor</th><th className="p-2">Action</th><th className="p-2">Ref</th><th className="p-2">Detail</th></tr></thead>
              <tbody>{st.audit.slice().reverse().slice(0, 300).map((a) => <tr key={a.id} className="border-t border-border"><td className="p-2">{fmtTime(a.at)}</td><td className="p-2">{a.actor}</td><td className="p-2 font-mono">{a.action}</td><td className="p-2">{a.ref}</td><td className="p-2">{a.detail}</td></tr>)}</tbody>
            </table>
            <div className="p-3"><SmallButton onClick={() => downloadBlob(`inraf-audit-${Date.now()}.csv`, toCsv(st.audit.map((a) => ({ at: a.at, actor: a.actor, action: a.action, ref: a.ref, detail: a.detail }))), "text/csv")} testId="button-export-audit"><Download className="h-4 w-4" />Export audit CSV</SmallButton></div>
          </Card>
        )}
      </div>
    </Shell>
  );
}
