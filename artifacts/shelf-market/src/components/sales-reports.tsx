/**
 * Monthly sales reports (Stage 2, switch `salesReporting`). The shop reports, per shelf and month, how many of each
 * product sold, starting from what InRaf already recorded; the maker confirms or disputes. A confirmed report is a
 * figure both sides agree on, which later market insights can build on.
 */
import { useMemo, useState } from "react";
import { Card, Empty, ErrorNote, Field, Notice, Pill, SmallButton, inputCls } from "@/components/kit";
import { PrimaryButton } from "@/components/shell";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import { useFeature } from "@/hooks/use-feature";
import { draftSalesReport, monthOf, reportFor, reportTotals } from "@/lib/marketplace";
import { contractStatus, shelfLabel } from "@/lib/selectors";
import { holderOf } from "@/lib/ops";
import { usd } from "@/lib/store";
import { fmtTime } from "@/lib/util";
import type { SalesReport, Shop, State } from "@/lib/types";
import { intlTag, t, tm } from "@/i18n";

const TONE = { submitted: "warn", confirmed: "good", disputed: "bad" } as const;
const lastMonths = (n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); return monthOf(d.toISOString()); });
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString(intlTag(), { month: "long", year: "numeric", timeZone: "UTC" });

function ReportRow({ r, st, children }: { r: SalesReport; st: State; children?: React.ReactNode }) {
  const tot = reportTotals(r);
  const shop = st.shops.find((s) => s.id === r.shopId);
  const tok = st.tokens.find((x) => x.id === r.tokenId);
  return (
    <li className="space-y-2 py-3" data-testid={`row-sales-report-${r.id}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="min-w-0 flex-1"><b>{monthName(r.month)}</b> · {shop && tok ? `${shelfLabel(shop, tok.slot)} · ${shop.name}` : r.ref} · {holderOf(st, r.holderId).name}</span>
        <Pill tone={TONE[r.status]} testId={`status-sales-report-${r.id}`}>{t(r.status)}</Pill>
      </div>
      <p className="text-sm text-muted-foreground">{t("{count} sold for {amount}", { count: tot.units, amount: usd(tot.revenue) })} · {tot.extraUnits > 0 ? t("{count} more than InRaf recorded", { count: tot.extraUnits }) : t("same as recorded on InRaf")} · {t("sent {time} by {name}", { time: fmtTime(r.submittedAt), name: r.submittedBy })}</p>
      <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">{t("Products")}</summary>
        <ul className="mt-1">{r.lines.map((l) => <li key={l.listingId} className="flex justify-between border-b border-border py-1"><span>{l.name}</span><span className="tabular-nums">{l.units} · {usd(l.revenue)}{l.units !== l.recordedUnits && <span className="text-muted-foreground"> {t("(recorded {count})", { count: l.recordedUnits })}</span>}</span></li>)}</ul>
        {r.note && <p className="mt-1 text-muted-foreground">{t("Shop's note: {note}", { note: r.note })}</p>}
      </details>
      {r.decisionNote && <p className="text-sm">{r.status === "disputed" ? t("Disputed: {note}", { note: r.decisionNote }) : t("Note: {note}", { note: r.decisionNote })}</p>}
      {children}
    </li>
  );
}

/** Owner portal: report a month for each signed shelf at the owner's shops. */
export function OwnerSalesReports({ st, shops }: { st: State; shops: Shop[] }) {
  const feature = useFeature("salesReporting");
  const { act, error, pending } = useAct();
  const ids = new Set(shops.map((s) => s.id));
  const shelves = st.tokens.filter((tk) => ids.has(tk.shopId) && !tk.released && (() => { const c = st.contracts.find((x) => x.id === tk.contractId); return c && contractStatus(c) !== "awaiting"; })());
  const [tokenId, setTokenId] = useState(shelves[0]?.id ?? "");
  const [month, setMonth] = useState(lastMonths(2)[1]);
  const draft = useMemo(() => (tokenId ? draftSalesReport(st, tokenId, month) : []), [st, tokenId, month]);
  const [edits, setEdits] = useState<Record<string, { units: string; revenue: string }>>({});
  const [note, setNote] = useState("");
  if (!feature.on) return null;
  const current = tokenId ? reportFor(st, tokenId, month) : undefined;
  const canSend = tokenId && (!current || current.status === "disputed");
  const reports = st.salesReports.filter((r) => ids.has(r.shopId)).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const val = (id: string, k: "units" | "revenue", fallback: number) => edits[`${tokenId}:${month}:${id}`]?.[k] ?? String(fallback);
  const set = (id: string, k: "units" | "revenue", v: string) => { const key = `${tokenId}:${month}:${id}`; const d = draft.find((x) => x.listingId === id)!; setEdits({ ...edits, [key]: { units: edits[key]?.units ?? String(d.units), revenue: edits[key]?.revenue ?? String(d.revenue), [k]: v } }); };
  const send = () => act(() => actions.submitSalesReport(tokenId, month, draft.map((d) => ({ listingId: d.listingId, units: Number(val(d.listingId, "units", d.units)), revenue: Number(val(d.listingId, "revenue", d.revenue)) })), note), t("Sales report sent to the maker")).then((r) => { if (r.ok) setNote(""); });
  return (
    <Card className="space-y-4" testId="card-owner-sales-reports">
      <div>
        <p className="font-display text-lg font-bold">{t("Monthly sales reports")}</p>
        <p className="text-sm text-muted-foreground">{t("Once a month, tell each maker what sold on their shelf, including sales you didn't record in InRaf. The form starts from what InRaf recorded; the maker confirms or disputes it.")}</p>
      </div>
      {feature.preview && <Notice tone="info">{t("Preview: sales reporting is switched off for everyone else.")}</Notice>}
      {shelves.length === 0 ? <Empty title={t("No signed rentals yet")} text={t("Reports open once a rental agreement is signed.")} /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Shelf")}><select value={tokenId} onChange={(e) => setTokenId(e.target.value)} className={inputCls} data-testid="select-report-shelf">{shelves.map((tk) => { const s = st.shops.find((x) => x.id === tk.shopId)!; return <option key={tk.id} value={tk.id}>{shelfLabel(s, tk.slot)} · {s.name} · {holderOf(st, tk.holderId).name}</option>; })}</select></Field>
            <Field label={t("Month")}><select value={month} onChange={(e) => setMonth(e.target.value)} className={inputCls} data-testid="select-report-month">{lastMonths(6).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select></Field>
          </div>
          {current && current.status !== "disputed" ? <Notice tone="mute">{current.status === "confirmed" ? t("{month} is already confirmed by the maker.", { month: monthName(month) }) : t("{month} is already sent and waiting for the maker.", { month: monthName(month) })}</Notice> : draft.length === 0 ? <Notice tone="mute">{t("There are no products on this shelf yet.")}</Notice> : (
            <div className="space-y-2">
              {current?.status === "disputed" && <Notice tone="warn">{t("The maker disputed the last report: {note}. Send a corrected one.", { note: current.decisionNote })}</Notice>}
              <div className="hidden grid-cols-[1fr_90px_110px] gap-2 text-xs text-muted-foreground sm:grid"><span>{t("Product")}</span><span>{t("Units sold")}</span><span>{t("Takings")}</span></div>
              {draft.map((d) => (
                <div key={d.listingId} className="grid grid-cols-[1fr_90px_110px] items-center gap-2 text-sm" data-testid={`row-report-line-${d.listingId}`}>
                  <span className="min-w-0 truncate">{d.name}<span className="block text-xs text-muted-foreground">{t("recorded in InRaf: {count} · {amount}", { count: d.recordedUnits, amount: usd(d.recordedRevenue) })}</span></span>
                  <input type="number" min={d.recordedUnits} value={val(d.listingId, "units", d.units)} onChange={(e) => set(d.listingId, "units", e.target.value)} className={inputCls} aria-label={t("{product} units", { product: d.name })} data-testid={`input-report-units-${d.listingId}`} />
                  <input type="number" min={0} step="0.01" value={val(d.listingId, "revenue", d.revenue)} onChange={(e) => set(d.listingId, "revenue", e.target.value)} className={inputCls} aria-label={t("{product} takings", { product: d.name })} data-testid={`input-report-revenue-${d.listingId}`} />
                </div>
              ))}
              <Field label={t("Note for the maker (optional)")}><input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} data-testid="input-report-note" /></Field>
              <ErrorNote error={error && tm(error)} />
              <PrimaryButton disabled={pending || !canSend} onClick={send} data-testid="button-send-report">{t("Send {month} to the maker", { month: monthName(month) })}</PrimaryButton>
            </div>
          )}
        </>
      )}
      {reports.length > 0 && <div><p className="text-sm font-medium">{t("Sent reports")}</p><ul className="divide-y divide-border">{reports.slice(0, 24).map((r) => <ReportRow key={r.id} r={r} st={st} />)}</ul></div>}
    </Card>
  );
}

/** Maker portal: reports from shops to confirm or dispute. */
export function MakerSalesReports({ st, holderId }: { st: State; holderId: string }) {
  const feature = useFeature("salesReporting");
  const { act, error, pending } = useAct();
  const [why, setWhy] = useState<Record<string, string>>({});
  if (!feature.on) return null;
  const reports = st.salesReports.filter((r) => r.holderId === holderId).sort((a, b) => Number(b.status === "submitted") - Number(a.status === "submitted") || b.submittedAt.localeCompare(a.submittedAt));
  return (
    <Card className="space-y-3" testId="card-maker-sales-reports">
      <div>
        <p className="font-display text-lg font-bold">{t("Monthly sales reports from shops")}</p>
        <p className="text-sm text-muted-foreground">{t("Shops report what sold on your shelf each month. Confirm it if it matches what you know, or dispute it with a reason and the shop can correct it.")}</p>
      </div>
      {feature.preview && <Notice tone="info">{t("Preview: sales reporting is switched off for everyone else.")}</Notice>}
      <ErrorNote error={error && tm(error)} />
      {reports.length === 0 ? <p className="text-sm text-muted-foreground">{t("No reports yet.")}</p> : (
        <ul className="divide-y divide-border">{reports.map((r) => (
          <ReportRow key={r.id} r={r} st={st}>
            {r.status === "submitted" && (
              <div className="flex flex-wrap items-center gap-2">
                <SmallButton tone="solid" disabled={pending} onClick={() => act(() => actions.decideSalesReport(r.id, true, ""), t("Report confirmed"))} testId={`button-confirm-report-${r.id}`}>{t("Confirm")}</SmallButton>
                <input value={why[r.id] ?? ""} onChange={(e) => setWhy({ ...why, [r.id]: e.target.value })} maxLength={500} placeholder={t("What looks wrong?")} className={`${inputCls} max-w-xs py-1.5 text-sm`} data-testid={`input-dispute-${r.id}`} />
                <SmallButton tone="danger" disabled={pending} onClick={() => act(() => actions.decideSalesReport(r.id, false, why[r.id] ?? ""), t("Report disputed"))} testId={`button-dispute-report-${r.id}`}>{t("Dispute")}</SmallButton>
              </div>
            )}
          </ReportRow>
        ))}</ul>
      )}
    </Card>
  );
}
