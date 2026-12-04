/**
 * Admin console panel for error alerts (server/errors.ts): every unexpected server error and every crash in a
 * visitor's browser, grouped by kind, with how often and when. Marking one fixed means an email comes again if it
 * returns.
 */
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Card, Empty, ErrorNote, Notice, Pill, SmallButton } from "@/components/kit";
import { apiRequest } from "@/lib/store";
import { fmtTime } from "@/lib/util";
import { t, tm, msg } from "@/i18n";

interface ErrorRow {
  id: string; source: "server" | "browser" | "check"; message: string; detail: string; path: string; count: number;
  first_at: string; last_at: string; alerted_at: string | null; resolved_at: string | null; resolved_by: string | null;
}

const SOURCE: Record<ErrorRow["source"], string> = { server: msg("Server"), browser: msg("Visitor's browser"), check: msg("Nightly check") };

export function ErrorsPanel() {
  const [rows, setRows] = useState<ErrorRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [showFixed, setShowFixed] = useState(false);
  const load = () => { setError(null); void apiRequest<{ errors: ErrorRow[] }>("/admin/errors").then((r) => { if (r.ok) setRows(r.errors); else setError(tm(r.error) || t("Couldn't load.")); }).catch(() => setError(t("Couldn't reach the server."))); };
  useEffect(load, []);
  const mark = async (id: string, resolved: boolean) => {
    try { const r = await apiRequest<{ errors: ErrorRow[] }>(`/admin/errors/${id}`, { resolved }); if (r.ok) setRows(r.errors); else setError(tm(r.error) || t("Couldn't update.")); }
    catch { setError(t("Couldn't reach the server.")); }
  };
  const openRows = rows?.filter((r) => !r.resolved_at) ?? [];
  const fixedRows = rows?.filter((r) => r.resolved_at) ?? [];
  const list = showFixed ? fixedRows : openRows;

  return (
    <div className="space-y-4">
      <Notice>{t("Errors on the server and crashes in visitors' browsers are recorded here, grouped by kind. The team (ADMIN_EMAILS) gets an email the first time a kind appears, at most once every 6 hours per kind and 20 a day. Messages are stored without email addresses, tokens or query strings.")}</Notice>
      <ErrorNote error={error} />
      <div className="flex flex-wrap items-center gap-2">
        <SmallButton tone={showFixed ? "outline" : "solid"} onClick={() => setShowFixed(false)} testId="button-errors-open">{t("Open ({count})", { count: openRows.length })}</SmallButton>
        <SmallButton tone={showFixed ? "solid" : "outline"} onClick={() => setShowFixed(true)} testId="button-errors-fixed">{t("Marked fixed ({count})", { count: fixedRows.length })}</SmallButton>
        <SmallButton tone="outline" onClick={load} testId="button-errors-refresh"><RefreshCw className="me-1 inline h-3.5 w-3.5" />{t("Refresh")}</SmallButton>
      </div>
      {rows === null ? null : list.length === 0 ? (
        <Empty title={showFixed ? t("Nothing marked fixed") : t("No open errors")} text={showFixed ? undefined : t("When something breaks for a visitor, it shows up here and you get an email.")} />
      ) : list.map((r) => (
        <Card key={r.id} testId={`card-error-${r.id}`}>
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold">{r.message}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t(SOURCE[r.source])}{r.path ? ` · ${r.path}` : ""} · {t("{count} time", { count: r.count }, "{count} times")} · {t("last {time}", { time: fmtTime(r.last_at) })} · {t("first {time}", { time: fmtTime(r.first_at) })}
                {r.resolved_at ? ` · ${r.resolved_by ? t("marked fixed {time} by {who}", { time: fmtTime(r.resolved_at), who: r.resolved_by }) : t("marked fixed {time}", { time: fmtTime(r.resolved_at) })}` : ""}
              </p>
            </div>
            <Pill tone={r.resolved_at ? "good" : r.source === "check" ? "warn" : "bad"}>{r.resolved_at ? t("fixed") : t("open")}</Pill>
            {r.detail && <SmallButton tone="outline" onClick={() => setOpen(open === r.id ? null : r.id)} testId={`button-error-detail-${r.id}`}>{open === r.id ? t("Hide details") : t("Details")}</SmallButton>}
            <SmallButton tone="outline" onClick={() => void mark(r.id, !r.resolved_at)} testId={`button-error-resolve-${r.id}`}>{r.resolved_at ? t("Reopen") : t("Mark fixed")}</SmallButton>
          </div>
          {open === r.id && <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded bg-muted p-3 text-xs">{r.detail}</pre>}
        </Card>
      ))}
    </div>
  );
}
