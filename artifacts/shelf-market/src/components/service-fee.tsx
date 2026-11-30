/**
 * InRaf's service fee on screen (src/lib/pricing.ts): the preview a maker sees before requesting a shelf, the box
 * shown before accepting an offer, and the list of monthly fee invoices for the maker and the InRaf team. The fee is
 * paid to InRaf, never to the shop, so these never mix with rent.
 */
import { useState } from "react";
import { BadgePercent, CheckCircle2, Gift, Receipt } from "lucide-react";
import { GhostButton, PrimaryButton } from "@/components/shell";
import { ErrorNote, Field, Modal, Pill, SmallButton, inputCls } from "@/components/kit";
import { usd } from "@/lib/store";
import { actions } from "@/lib/actions";
import { feeStatus } from "@/lib/ops";
import { describeFee, serviceFeeFor } from "@/lib/pricing";
import { PAYMENT_METHODS } from "@/lib/payments";
import { longDate } from "@/lib/agreement";
import { holderOf } from "@/lib/ops";
import { fmtDate, today } from "@/lib/util";
import type { Result, ServiceFeeInvoice, ServiceFeeTerms, State } from "@/lib/types";

type Act = (fn: () => Result | Promise<Result>, success?: string) => Promise<Result>;

/** What this rent would cost in InRaf fees for this maker right now (the server freezes the real figure on request). */
export function FeePreviewRow({ st, holderId, rent }: { st: State; holderId: string; rent: number }) {
  const f = serviceFeeFor(st, holderId, rent);
  return (
    <div className="flex justify-between gap-2 text-muted-foreground" data-testid="row-fee-preview">
      <dt className="flex items-center gap-1"><BadgePercent className="h-3.5 w-3.5" />InRaf service fee</dt>
      <dd className="text-right">{f.waived ? <span className="font-medium text-primary">Free · first rental</span> : `${usd(f.monthly)}/month`}</dd>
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
        <p className="font-semibold">InRaf service fee: {fee.waived ? "none" : `${usd(fee.monthly)} a month`}</p>
        <p className="text-muted-foreground">
          {fee.waived
            ? "This is your first rental on InRaf, so there is no InRaf fee for it. Later rentals and renewals carry the fee."
            : `${describeFee(fee, usd)}, for ${months} month${months === 1 ? "" : "s"}. Paid to InRaf, separately from the rent, which you pay the shop directly. The shop pays InRaf nothing.`}
        </p>
      </div>
    </div>
  );
}

function FeeNote({ f }: { f: ServiceFeeInvoice }) {
  if (f.waived) return <span className="block text-xs text-muted-foreground">Waived {longDate(f.waived.at)}: {f.waived.reason}</span>;
  if (f.paidAt) return <span className="block text-xs text-muted-foreground">Received by InRaf {longDate(f.paidAt)}{f.method ? ` by ${f.method}` : ""}{f.reference ? ` · ref. ${f.reference}` : ""}{f.receiptRef ? ` · receipt ${f.receiptRef}` : ""}</span>;
  if (f.reported) return <span className="block text-xs text-amber-700">Reported paid on {longDate(f.reported.paidOn)} by {f.reported.method}{f.reported.reference ? ` (ref. ${f.reported.reference})` : ""}: waiting for InRaf to confirm</span>;
  return null;
}

function ReportFee({ f, act, pending }: { f: ServiceFeeInvoice; act: Act; pending: boolean }) {
  const [open, setOpen] = useState(false); const [error, setError] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState(today()); const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]); const [reference, setReference] = useState("");
  const submit = async () => { const r = await act(() => actions.reportServiceFeePaid(f.id, { paidOn, method, reference }), "InRaf has been told"); if (r.ok) { setOpen(false); setError(null); } else setError(r.error); };
  return (
    <>
      <SmallButton tone={f.reported ? "outline" : "solid"} disabled={pending} onClick={() => { setError(null); setOpen(true); }} testId={`button-report-fee-${f.id}`}><Receipt className="h-4 w-4" />{f.reported ? "Update payment details" : "I've paid"}</SmallButton>
      <Modal open={open} onClose={() => setOpen(false)} title={`Tell InRaf you paid ${f.ref}`}>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{f.label} · {usd(f.amount)}. InRaf confirms once the payment arrives and sends you a receipt.</p>
          <Field label="Date you paid"><input type="date" max={today()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} className={inputCls} data-testid="input-fee-paid-on" /></Field>
          <Field label="How you paid"><select value={method} onChange={(e) => setMethod(e.target.value)} className={inputCls} data-testid="select-fee-method">{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Reference (optional)"><input value={reference} onChange={(e) => setReference(e.target.value.slice(0, 120))} className={inputCls} placeholder="Transfer reference" data-testid="input-fee-reference" /></Field>
        </div>
        <div className="mt-3"><ErrorNote error={error} /></div>
        <div className="mt-5 flex gap-2"><PrimaryButton className="flex-1" disabled={pending} onClick={() => void submit()} data-testid="button-fee-report-submit">Send to InRaf</PrimaryButton><GhostButton onClick={() => setOpen(false)}>Cancel</GhostButton></div>
      </Modal>
    </>
  );
}

/** Monthly fee invoices. The maker can report paying; the InRaf team confirms receipt or waives a month. */
export function ServiceFeeList({ st, fees, viewer, act, pending, showWho }: { st: State; fees: ServiceFeeInvoice[]; viewer: "holder" | "admin"; act: Act; pending: boolean; showWho?: boolean }) {
  if (fees.length === 0) return <p className="py-2 text-sm text-muted-foreground">No InRaf service fees.</p>;
  return (
    <ul className="divide-y divide-border" data-testid="list-service-fees">
      {fees.map((f) => {
        const s = feeStatus(f);
        const open = s === "due" || s === "overdue";
        return (
          <li key={f.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm" data-testid={`row-fee-${f.id}`}>
            <span className="min-w-0 flex-1"><b>{f.label}</b><br /><span className="text-xs text-muted-foreground">{f.ref} · due {fmtDate(f.dueDate)}{showWho ? ` · ${holderOf(st, f.holderId).name} · ${st.shops.find((x) => x.id === f.shopId)?.name ?? ""}` : ""}</span><FeeNote f={f} /></span>
            <span className="tabular-nums">{usd(f.amount)}</span>
            <Pill tone={s === "paid" || s === "waived" ? "good" : s === "overdue" ? "bad" : s === "void" ? "mute" : undefined}>{s}</Pill>
            {viewer === "holder" && open && <ReportFee f={f} act={act} pending={pending} />}
            {viewer === "admin" && open && <>
              <SmallButton tone="solid" disabled={pending} onClick={() => act(() => actions.confirmServiceFeePaid(f.id, { method: f.reported?.method ?? PAYMENT_METHODS[0], reference: f.reported?.reference }), "Fee confirmed as received")} testId={`button-confirm-fee-${f.id}`}><CheckCircle2 className="h-4 w-4" />Confirm received</SmallButton>
              <SmallButton disabled={pending} onClick={() => { const r = window.prompt("Reason for waiving this month (the maker sees it)"); if (r !== null) act(() => actions.waiveServiceFee(f.id, r), "Fee waived"); }} testId={`button-waive-fee-${f.id}`}>Waive</SmallButton>
            </>}
          </li>
        );
      })}
    </ul>
  );
}

/** How the maker pays InRaf while there is no card checkout: honest instructions, no invented bank details. */
export const FEE_PAYMENT_NOTE = "Pay InRaf's fee using the payment details the InRaf team sends you, then tell us here with “I've paid”. Rent and deposits still go directly to the shop.";
