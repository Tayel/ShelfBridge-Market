import { fmtLongDate } from "@/lib/util";
/**
 * InRaf's service fee on screen (src/lib/pricing.ts): the preview a maker sees before requesting a shelf, the box
 * shown before accepting an offer, and the list of monthly fee invoices for the maker and the InRaf team. The fee is
 * paid to InRaf, never to the shop, so these never mix with rent.
 */
import { useState } from "react";
import { BadgePercent, CheckCircle2, Gift, Receipt } from "lucide-react";
import { GhostButton, PrimaryButton } from "@/components/shell";
import { ErrorNote, Field, Modal, Pill, SmallButton, inputCls } from "@/components/kit";
import { eur } from "@/lib/store";
import { actions } from "@/lib/actions";
import { feeStatus } from "@/lib/ops";
import { describeFee, serviceFeeFor } from "@/lib/pricing";
import { PAYMENT_METHODS } from "@/lib/payments";
import { holderOf } from "@/lib/ops";
import { PayByCard, useCardPayments } from "@/components/plan-billing";
import { fmtDate, today } from "@/lib/util";
import type { Result, ServiceFeeInvoice, ServiceFeeTerms, State } from "@/lib/types";
import { msg, t, tm } from "@/i18n";

type Act = (fn: () => Result | Promise<Result>, success?: string) => Promise<Result>;

/** What this rent would cost in InRaf fees for this maker right now (the server freezes the real figure on request). */
export function FeePreviewRow({ st, holderId, rent }: { st: State; holderId: string; rent: number }) {
  const f = serviceFeeFor(st, holderId, rent);
  return (
    <div className="flex justify-between gap-2 text-muted-foreground" data-testid="row-fee-preview">
      <dt className="flex items-center gap-1"><BadgePercent className="h-3.5 w-3.5" />{t("InRaf placement fee")}</dt>
      <dd className="text-end">{f.waived ? <span className="font-medium text-primary">{t("Free · first rental")}</span> : t("{amount}/month", { amount: eur(f.monthly) })}</dd>
    </div>
  );
}

/** The fee as the offer states it, shown next to the acceptance boxes so nobody accepts without seeing it. */
export function FeeDisclosure({ fee, months }: { fee?: ServiceFeeTerms; months: number }) {
  if (!fee) return null;
  return (
    <div className={`flex items-start gap-3 rounded-2xl border p-3 text-sm ${fee.waived ? "border-primary/30 bg-primary/5" : "border-border bg-muted/40"}`} data-testid="card-fee-disclosure">
      {fee.waived ? <Gift className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> : <BadgePercent className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
      <div>
        <p className="font-semibold">{fee.waived ? t("InRaf placement fee: none") : t("InRaf placement fee: {amount} a month", { amount: eur(fee.monthly) })}</p>
        <p className="text-muted-foreground">
          {fee.waived
            ? t("This is your first rental on InRaf, so there is no InRaf fee for it. Later rentals and renewals carry the fee.")
            : t("{fee}, for {count} month. Paid to InRaf, separately from the rent, which you pay the shop directly. InRaf takes no commission on your sales.", { fee: tm(describeFee(fee, eur)), count: months }, "{fee}, for {count} months. Paid to InRaf, separately from the rent, which you pay the shop directly. InRaf takes no commission on your sales.")}
        </p>
      </div>
    </div>
  );
}

function FeeNote({ f }: { f: ServiceFeeInvoice }) {
  if (f.waived) return <span className="block text-xs text-muted-foreground">{t("Waived {date}: {reason}", { date: fmtLongDate(f.waived.at), reason: f.waived.reason })}</span>;
  if (f.paidAt) return <span className="block text-xs text-muted-foreground">{f.method ? t("Received by InRaf {date} by {method}", { date: fmtLongDate(f.paidAt), method: t(f.method) }) : t("Received by InRaf {date}", { date: fmtLongDate(f.paidAt) })}{f.reference ? ` · ${t("ref. {ref}", { ref: f.reference })}` : ""}{f.receiptRef ? ` · ${t("receipt {ref}", { ref: f.receiptRef })}` : ""}</span>;
  if (f.reported) return <span className="block text-xs text-amber-700">{f.reported.reference ? t("Reported paid on {date} by {method} (ref. {ref}): waiting for InRaf to confirm", { date: fmtLongDate(f.reported.paidOn), method: t(f.reported.method), ref: f.reported.reference }) : t("Reported paid on {date} by {method}: waiting for InRaf to confirm", { date: fmtLongDate(f.reported.paidOn), method: t(f.reported.method) })}</span>;
  return null;
}

function ReportFee({ f, act, pending }: { f: ServiceFeeInvoice; act: Act; pending: boolean }) {
  const [open, setOpen] = useState(false); const [error, setError] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState(today()); const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]); const [reference, setReference] = useState("");
  const submit = async () => { const r = await act(() => actions.reportServiceFeePaid(f.id, { paidOn, method, reference }), t("InRaf has been told")); if (r.ok) { setOpen(false); setError(null); } else setError(r.error); };
  return (
    <>
      <SmallButton tone={f.reported ? "outline" : "solid"} disabled={pending} onClick={() => { setError(null); setOpen(true); }} testId={`button-report-fee-${f.id}`}><Receipt className="h-4 w-4" />{f.reported ? t("Update payment details") : t("I've paid")}</SmallButton>
      <Modal open={open} onClose={() => setOpen(false)} title={t("Tell InRaf you paid {ref}", { ref: f.ref })}>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{tm(f.label)} · {eur(f.amount)}. {t("InRaf confirms once the payment arrives and sends you a receipt.")}</p>
          <Field label={t("Date you paid")}><input type="date" max={today()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} className={inputCls} data-testid="input-fee-paid-on" /></Field>
          <Field label={t("How you paid")}><select value={method} onChange={(e) => setMethod(e.target.value)} className={inputCls} data-testid="select-fee-method">{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field>
          <Field label={t("Reference (optional)")}><input value={reference} onChange={(e) => setReference(e.target.value.slice(0, 120))} className={inputCls} placeholder={t("Transfer reference")} data-testid="input-fee-reference" /></Field>
        </div>
        <div className="mt-3"><ErrorNote error={error && tm(error)} /></div>
        <div className="mt-5 flex gap-2"><PrimaryButton className="flex-1" disabled={pending} onClick={() => void submit()} data-testid="button-fee-report-submit">{t("Send to InRaf")}</PrimaryButton><GhostButton onClick={() => setOpen(false)}>{t("Cancel")}</GhostButton></div>
      </Modal>
    </>
  );
}

/** Monthly fee invoices. The maker can report paying; the InRaf team confirms receipt or waives a month. */
export function ServiceFeeList({ st, fees, viewer, act, pending, showWho }: { st: State; fees: ServiceFeeInvoice[]; viewer: "holder" | "admin"; act: Act; pending: boolean; showWho?: boolean }) {
  const card = useCardPayments();
  if (fees.length === 0) return <p className="py-2 text-sm text-muted-foreground">{t("No InRaf placement fees.")}</p>;
  return (
    <ul className="divide-y divide-border" data-testid="list-service-fees">
      {fees.map((f) => {
        const s = feeStatus(f);
        const open = s === "due" || s === "overdue";
        return (
          <li key={f.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm" data-testid={`row-fee-${f.id}`}>
            <span className="min-w-0 flex-1"><b>{tm(f.label)}</b><br /><span className="text-xs text-muted-foreground">{f.ref} · {t("due {date}", { date: fmtDate(f.dueDate) })}{showWho ? ` · ${holderOf(st, f.holderId).name} · ${st.shops.find((x) => x.id === f.shopId)?.name ?? ""}` : ""}</span><FeeNote f={f} /></span>
            <span className="tabular-nums">{eur(f.amount)}</span>
            <Pill tone={s === "paid" || s === "waived" ? "good" : s === "overdue" ? "bad" : s === "void" ? "mute" : "warn"}>{t(s)}</Pill>
            {viewer === "holder" && open && card && <PayByCard id={f.id} />}
            {viewer === "holder" && open && <ReportFee f={f} act={act} pending={pending} />}
            {viewer === "admin" && open && <>
              <SmallButton tone="solid" disabled={pending} onClick={() => act(() => actions.confirmServiceFeePaid(f.id, { method: f.reported?.method ?? PAYMENT_METHODS[0], reference: f.reported?.reference }), t("Fee confirmed as received"))} testId={`button-confirm-fee-${f.id}`}><CheckCircle2 className="h-4 w-4" />{t("Confirm received")}</SmallButton>
              <SmallButton disabled={pending} onClick={() => { const r = window.prompt(t("Reason for waiving this month (the maker sees it)")); if (r !== null) act(() => actions.waiveServiceFee(f.id, r), t("Fee waived")); }} testId={`button-waive-fee-${f.id}`}>{t("Waive")}</SmallButton>
            </>}
          </li>
        );
      })}
    </ul>
  );
}

/** How the maker pays InRaf while there is no card checkout: honest instructions, no invented bank details. Show with t(FEE_PAYMENT_NOTE). */
export const FEE_PAYMENT_NOTE = msg("Pay InRaf's fee using the payment details the InRaf team sends you, then tell us here with “I've paid”. Rent and deposits still go directly to the shop.");
