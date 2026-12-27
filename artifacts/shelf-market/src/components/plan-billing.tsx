/** The shop's InRaf plan: choosing it, its monthly invoices and paying them. The InRaf team sees the same list. */
import { useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Receipt } from "lucide-react";
import { GhostButton, PrimaryButton } from "@/components/shell";
import { Card, ErrorNote, Field, Modal, Notice, Pill, SmallButton, inputCls } from "@/components/kit";
import { LIVE, apiRequest } from "@/lib/store";
import { actions } from "@/lib/actions";
import { PAYMENT_METHODS } from "@/lib/payments";
import { PLANS, PLAN_IDS, PLAN_TRIAL_DAYS, firstRentalStart, planInvoiceStatus, planOf, planPrice, rentalsHeld, trialEnd } from "@/lib/plans";
import { pricingOf } from "@/lib/pricing";
import { eur, eurShort, fmtDate, fmtLongDate, today } from "@/lib/util";
import type { PlanInvoice, Result, Shop, State } from "@/lib/types";
import { t, tm } from "@/i18n";

type Act = (fn: () => Result | Promise<Result>, success?: string) => Promise<Result>;

/** Whether InRaf's own invoices can be paid by card on this server (off until Stripe is connected). */
export function useCardPayments() {
  const [card, setCard] = useState(false);
  useEffect(() => { if (LIVE) void apiRequest<{ card?: boolean }>("/billing").then((r) => setCard(!!r.card)).catch(() => {}); }, []);
  return card;
}
export function PayByCard({ id }: { id: string }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setError(null);
    try { const r = await apiRequest<{ url?: string }>("/billing/checkout", { invoice: id }); if (r.url) { window.location.assign(r.url); return; } setError(r.error ? tm(r.error) : t("The card page didn't open. Please try again.")); }
    catch { setError(t("The card page didn't open. Please try again.")); }
    setBusy(false);
  };
  return <><SmallButton tone="solid" disabled={busy} onClick={() => void go()} testId={`button-card-${id}`}><CreditCard className="h-4 w-4" />{t("Pay by card")}</SmallButton>{error && <span className="basis-full text-xs text-destructive" role="alert">{error}</span>}</>;
}

export function PlanPanel({ st, shops, act, pending }: { st: State; shops: Shop[]; act: Act; pending: boolean }) {
  const p = pricingOf(st);
  return <>{shops.filter((s) => !s.seeded).map((s) => {
    const now = planOf(s), held = rentalsHeld(st, s.id), first = firstRentalStart(st, s.id);
    const line = !first ? t("Nothing to pay yet. Your plan starts {days} days after your first rental begins.", { days: PLAN_TRIAL_DAYS })
      : trialEnd(first) > today() ? t("Free until {date}. After that, billed monthly while a shelf is rented.", { date: fmtDate(trialEnd(first)) })
        : t("Billed monthly while a shelf is rented. No rental, no bill.");
    return (
      <Card key={s.id} testId={`card-plan-${s.id}`}>
        <h3 className="font-display text-xl font-bold">{shops.length > 1 ? t("InRaf plan for {shop}", { shop: s.name }) : t("Your InRaf plan")}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{line}</p>
        <div className="mt-4 grid gap-3 md:grid-cols-3" role="group" aria-label={t("Plans")}>
          {PLAN_IDS.map((id) => {
            const x = PLANS[id], on = id === now, tight = x.maxRentals !== null && held > x.maxRentals;
            const price = on && s.plan ? s.plan.monthly : planPrice(p, id);
            return (
              <div key={id} className={`flex flex-col rounded-2xl border-2 p-4 ${on ? "border-primary bg-primary/5" : "border-border"}`}>
                <p className="font-semibold">{t(x.name)}</p><p className="font-display text-2xl font-extrabold">{eurShort(price)} <span className="text-sm font-normal text-muted-foreground">{t("a month")}</span></p>
                <p className="mb-3 mt-1 text-sm">{x.maxRentals === null ? t("Unlimited rentals at once") : t("Up to {count} rental at once", { count: x.maxRentals }, "Up to {count} rentals at once")}</p>
                <div className="mt-auto">{on ? <Pill tone="good">{t("Your plan")}</Pill> : <SmallButton disabled={pending || tight} onClick={() => act(() => actions.setShopPlan(s.id, id), t("Plan changed"))} testId={`button-plan-${s.id}-${id}`}>{tight ? t("Too small for your {count} rentals", { count: held }) : t("Choose this plan")}</SmallButton>}</div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{t("{count} rental uses this plan now.", { count: held }, "{count} rentals use this plan now.")} {t("A change applies from the next invoice.")}</p>
      </Card>
    );
  })}</>;
}

function ReportPlan({ f, act, pending }: { f: PlanInvoice; act: Act; pending: boolean }) {
  const [open, setOpen] = useState(false); const [error, setError] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState(today()); const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]); const [reference, setReference] = useState("");
  const submit = async () => { const r = await act(() => actions.reportPlanPaid(f.id, { paidOn, method, reference }), t("InRaf has been told")); if (r.ok) { setOpen(false); setError(null); } else setError(r.error); };
  return (
    <>
      <SmallButton disabled={pending} onClick={() => { setError(null); setOpen(true); }} testId={`button-report-plan-${f.id}`}><Receipt className="h-4 w-4" />{f.reported ? t("Update payment details") : t("I've paid")}</SmallButton>
      <Modal open={open} onClose={() => setOpen(false)} title={t("Tell InRaf you paid {ref}", { ref: f.ref })}>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{tm(f.label)} · {eur(f.amount)}. {t("InRaf confirms once the payment arrives and sends you a receipt.")}</p>
          <Field label={t("Date you paid")}><input type="date" max={today()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} className={inputCls} /></Field>
          <Field label={t("How you paid")}><select value={method} onChange={(e) => setMethod(e.target.value)} className={inputCls}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field>
          <Field label={t("Reference (optional)")}><input value={reference} onChange={(e) => setReference(e.target.value.slice(0, 120))} className={inputCls} placeholder={t("Transfer reference")} /></Field>
        </div>
        <div className="mt-3"><ErrorNote error={error && tm(error)} /></div>
        <div className="mt-5 flex gap-2"><PrimaryButton className="flex-1" disabled={pending} onClick={() => void submit()} data-testid="button-plan-report-submit">{t("Send to InRaf")}</PrimaryButton><GhostButton onClick={() => setOpen(false)}>{t("Cancel")}</GhostButton></div>
      </Modal>
    </>
  );
}

export function PlanInvoices({ st, rows, viewer, act, pending }: { st: State; rows: PlanInvoice[]; viewer: "owner" | "admin"; act: Act; pending: boolean }) {
  const card = useCardPayments();
  if (!rows.length) return <p className="py-2 text-sm text-muted-foreground">{t("No plan invoices yet.")}</p>;
  return (
    <>
      {viewer === "owner" && !card && <Notice tone="mute">{t("Pay with the bank details the InRaf team sends you, then tell us here with “I've paid”.")}</Notice>}
      <ul className="divide-y divide-border" data-testid="list-plan-invoices">
        {rows.slice().sort((a, b) => b.periodStart.localeCompare(a.periodStart)).map((f) => {
          const s = planInvoiceStatus(f), open = s === "due" || s === "overdue";
          return (
            <li key={f.id} className="flex flex-wrap items-center gap-2 py-3 text-sm" data-testid={`row-plan-${f.id}`}>
              <span className="min-w-0 flex-1"><b>{tm(f.label)}</b><br /><span className="text-xs text-muted-foreground">{f.ref} · {t("due {date}", { date: fmtDate(f.dueDate) })} · {st.shops.find((x) => x.id === f.shopId)?.name}</span>
                {f.waived && <span className="block text-xs text-muted-foreground">{t("Waived {date}: {reason}", { date: fmtLongDate(f.waived.at), reason: f.waived.reason })}</span>}
                {f.receiptRef && <span className="block text-xs text-muted-foreground">{t("receipt {ref}", { ref: f.receiptRef })}</span>}
                {open && f.reported && <span className="block text-xs text-amber-700">{t("Reported paid on {date} by {method}: waiting for InRaf to confirm", { date: fmtLongDate(f.reported.paidOn), method: t(f.reported.method) })}</span>}</span>
              <span className="tabular-nums">{eur(f.amount)}</span>
              <Pill tone={s === "paid" || s === "waived" ? "good" : s === "overdue" ? "bad" : s === "void" ? "mute" : "warn"}>{t(s)}</Pill>
              {viewer === "owner" && open && <>{card && <PayByCard id={f.id} />}<ReportPlan f={f} act={act} pending={pending} /></>}
              {viewer === "admin" && open && <>
                <SmallButton tone="solid" disabled={pending} onClick={() => act(() => actions.confirmPlanPaid(f.id, { method: f.reported?.method ?? PAYMENT_METHODS[0], reference: f.reported?.reference }), t("Plan payment confirmed"))} testId={`button-confirm-plan-${f.id}`}><CheckCircle2 className="h-4 w-4" />{t("Confirm received")}</SmallButton>
                <SmallButton disabled={pending} onClick={() => { const r = window.prompt(t("Reason for waiving this invoice (the shop sees it)")); if (r !== null) void act(() => actions.waivePlanInvoice(f.id, r), t("Invoice waived")); }} testId={`button-waive-plan-${f.id}`}>{t("Waive")}</SmallButton></>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Shown to the shop before it issues an offer, so nobody starts a plan without having seen its price. */
export function PlanDisclosure({ st, shop }: { st: State; shop: Shop }) {
  const id = planOf(shop), first = firstRentalStart(st, shop.id), price = shop.plan?.monthly ?? planPrice(pricingOf(st), id);
  return (
    <div className="rounded-2xl bg-muted/50 p-3 text-sm" data-testid="card-plan-disclosure">
      <p className="font-semibold">{t("Your InRaf plan: {plan}, {price} a month", { plan: t(PLANS[id].name), price: eurShort(price) })}</p>
      <p className="text-muted-foreground">{first ? t("Billed monthly while a shelf is rented, after your free first {days} days.", { days: PLAN_TRIAL_DAYS }) : t("If the maker accepts, your first {days} days are free. After that it's billed monthly while a shelf is rented. The rent is all yours.", { days: PLAN_TRIAL_DAYS })}</p>
    </div>
  );
}
