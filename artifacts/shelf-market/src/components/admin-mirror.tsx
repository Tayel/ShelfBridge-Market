/**
 * Admin console panel for the table copy of the marketplace (server/mirror.ts): is it in step with the document,
 * what did the last daily check find, and buttons to check now or rebuild it. Read-only for the marketplace.
 */
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Card, ErrorNote, Notice, Pill, SmallButton, Stat } from "@/components/kit";
import { apiRequest } from "@/lib/store";
import { fmtTime } from "@/lib/util";

interface Report { ok: boolean; documentVersion: number; mirrorVersion: number; caughtUp: boolean; repaired: boolean; records: number; differences: { table: string; id: string; problem: string }[]; differenceCount: number }
interface Status {
  enabled: boolean; documentVersion: number | null; mirrorVersion: number | null; syncedAt: string | null;
  error: string | null; errorAt: string | null; checkedAt: string | null; checkOk: boolean | null; lastCheck: Report | null;
  counts: Record<string, number>; historyRows: number;
}

const LABEL: Record<string, string> = {
  mkt_shops: "Shops", mkt_shelves: "Shelves", mkt_makers: "Makers", mkt_contracts: "Contracts", mkt_rent_invoices: "Rent invoices",
  mkt_listings: "Products", mkt_orders: "Orders", mkt_ledger: "Ledger entries", mkt_notices: "Notices", mkt_audit: "Audit entries",
  mkt_applications: "Applications", mkt_cases: "Store requests & incidents", mkt_deliveries: "Deliveries", mkt_stock_movements: "Stock movements",
  mkt_service_fees: "Service fees", mkt_sales_reports: "Monthly sales reports", mkt_settings: "Settings",
};

export function MirrorPanel() {
  const [st, setSt] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => { setError(null); void apiRequest<{ status: Status }>("/admin/mirror").then((r) => { if (r.ok) setSt(r.status); else setError(r.error ?? "Couldn't load."); }).catch(() => setError("Couldn't reach the server.")); };
  useEffect(load, []);
  const run = async (repair: boolean) => {
    setBusy(true);
    try { const r = await apiRequest<{ status: Status }>("/admin/mirror", { repair }); if (r.ok) setSt(r.status); else setError(r.error ?? "Couldn't run the check."); }
    catch { setError("Couldn't reach the server."); } finally { setBusy(false); }
  };

  const inStep = st && st.documentVersion !== null && st.mirrorVersion === st.documentVersion && !st.error;
  const tone = !st ? "mute" : st.checkOk === false || st.error ? "bad" : inStep ? "good" : "warn";
  const label = !st ? "loading" : !st.enabled ? "switched off" : st.checkOk === false ? "differences found" : st.error ? "last write failed" : inStep ? "in step" : "catching up";
  const last = st?.lastCheck;
  return (
    <div className="space-y-4">
      <Notice>The marketplace is still saved as one document, which the site reads. Every change is now also written, record by record, into proper tables, and a history that can only be added to. A check every night compares the two. Nothing reads the tables yet: they become the source only after they have matched for a good while.</Notice>
      <ErrorNote error={error} />
      <Card testId="card-mirror-status">
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-display min-w-0 flex-1 text-lg font-bold">Table copy</p>
          <Pill tone={tone} testId="status-mirror">{label}</Pill>
          <SmallButton tone="outline" disabled={busy} onClick={() => void run(false)} testId="button-mirror-check"><RefreshCw className="mr-1 inline h-3.5 w-3.5" />Check now</SmallButton>
          <SmallButton tone="outline" disabled={busy} onClick={() => { if (window.confirm("Rebuild the table copy from the marketplace document? The document isn't changed, and every correction is kept in the history.")) void run(true); }} testId="button-mirror-repair">Rebuild</SmallButton>
        </div>
        {st && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Document version" value={st.documentVersion ?? "–"} sub="changes saved so far" />
            <Stat label="Copy version" value={st.mirrorVersion ?? "–"} sub={st.syncedAt ? `written ${fmtTime(st.syncedAt)}` : "not written yet"} />
            <Stat label="Last check" value={st.checkedAt ? (st.checkOk ? "matched" : "differences") : "never"} sub={st.checkedAt ? fmtTime(st.checkedAt) : "runs nightly on the live site"} testId="text-mirror-check" />
            <Stat label="History entries" value={st.historyRows} sub="append-only" />
          </div>
        )}
        {st?.error && <p className="mt-3 text-sm text-destructive">Last write failed {st.errorAt ? fmtTime(st.errorAt) : ""}: {st.error}. The marketplace change itself was saved; the copy catches up on the next change or check.</p>}
        {last && !last.ok && (
          <div className="mt-3 text-sm">
            <p className="font-medium">{last.differenceCount} records differ from the document{last.differenceCount > last.differences.length ? ` (first ${last.differences.length} shown)` : ""}:</p>
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">{last.differences.map((d) => <li key={`${d.table}:${d.id}`}>{LABEL[d.table] ?? d.table} · {d.id} · {d.problem}</li>)}</ul>
          </div>
        )}
        {last?.ok && last.caughtUp && <p className="mt-3 text-sm text-muted-foreground">The last check brought the copy up to date first, then found it matched.</p>}
      </Card>
      {st && (
        <Card testId="card-mirror-counts">
          <p className="font-display text-lg font-bold">Records in the tables</p>
          <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(st.counts).map(([t, n]) => <li key={t} className="flex justify-between border-b border-border py-1"><span>{LABEL[t] ?? t}</span><span className="tabular-nums">{n}</span></li>)}
          </ul>
        </Card>
      )}
    </div>
  );
}
