/** Admin: InRaf's own income, the 90-day Lisbon scorecard, and people who asked to join. */
import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Card, ErrorNote, Field, Pill, SmallButton, Stat, inputCls } from "@/components/kit";
import { PlanInvoices } from "@/components/plan-billing";
import { LIVE, apiRequest, eur } from "@/lib/store";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import { platformRevenue } from "@/lib/billing";
import { LAUNCH_KINDS, launchMetrics, type LaunchMetric } from "@/lib/launch";
import { PLANS, PLAN_IDS, planInvoiceStatus } from "@/lib/plans";
import { realState } from "@/lib/samples";
import { fmtDate, today } from "@/lib/util";
import type { LaunchKind, State } from "@/lib/types";
import { LEAD_SOURCE_LABEL } from "@/pages/join";
import { t, tm, msg } from "@/i18n";

export function RevenuePanel({ st }: { st: State }) {
  const { act, error, pending } = useAct();
  const r = platformRevenue(realState(st));
  const rows = (st.planInvoices ?? []).slice().sort((a, b) => Number(!!b.reported && !b.paidAt) - Number(!!a.reported && !a.paidAt));
  return (
    <div className="space-y-4" data-testid="panel-revenue">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("Plan income agreed per month")} value={eur(r.mrr)} sub={t("{count} paying shop", { count: r.payingShops }, "{count} paying shops")} testId="text-mrr" />
        <Stat label={t("Billed this month")} value={eur(r.plansThisMonth + r.feesThisMonth)} sub={t("{plans} plans · {fees} placement fees", { plans: eur(r.plansThisMonth), fees: eur(r.feesThisMonth) })} />
        <Stat label={t("Received this month")} value={eur(r.receivedThisMonth)} sub={t("{amount} since the start", { amount: eur(r.received) })} />
        <Stat label={t("Overdue")} value={eur(r.overdue)} />
      </div>
      <Card>
        <h2 className="font-display text-lg font-bold">{t("Shops by plan")}</h2>
        <p className="mt-1 text-sm">{PLAN_IDS.map((id) => `${t(PLANS[id].name)}: ${r.byPlan[id]}`).join(" · ")} · {t("In their free month: {count}", { count: r.trialShops })}</p>
        <p className="mt-2 text-xs text-muted-foreground">{t("Income, not profit: hosting, payment costs, support, marketing and pay come out of it. Real shops only.")}</p>
      </Card>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-lg font-bold">{t("Plan invoices")}</h2><SmallButton disabled={pending} onClick={() => act(() => actions.billShopPlans(), t("Plan invoices are up to date"))} testId="button-bill-plans">{t("Create invoices due today")}</SmallButton></div>
        <p className="mt-1 text-xs text-muted-foreground">{t("Created automatically every night. {count} to confirm.", { count: rows.filter((f) => f.reported && ["due", "overdue"].includes(planInvoiceStatus(f))).length })}</p>
        <ErrorNote error={error} /><PlanInvoices st={st} rows={rows} viewer="admin" act={act} pending={pending} />
      </Card>
    </div>
  );
}

const show = (m: LaunchMetric, v: number | null) => (v === null ? "—" : m.unit === "money" ? eur(v) : m.unit === "pct" ? `${v}%` : m.unit === "score" ? `${v}/10` : String(v));
const PHASES = { 1: msg("Days 1–30: is there demand?"), 2: msg("Days 31–60: does a rental work?"), 3: msg("Days 61–90: does it pay?") } as const;
export function LaunchPanel({ st }: { st: State }) {
  const { act, error, pending } = useAct();
  const metrics = launchMetrics(st);
  const [f, setF] = useState<{ kind: LaunchKind; date: string; value: string; note: string }>({ kind: "shop_interview", date: today(), value: "", note: "" });
  const kind = LAUNCH_KINDS.find((x) => x.id === f.kind)!;
  const save = async () => { const r = await act(() => actions.addLaunchEntry({ kind: f.kind, date: f.date, value: f.value === "" ? undefined : Number(f.value), note: f.note }), t("Recorded")); if (r.ok) setF({ ...f, value: "", note: "" }); };
  return (
    <div className="space-y-6" data-testid="panel-launch">
      <p className="text-sm text-muted-foreground">{t("Our own targets for Lisbon, not industry figures. Real shops in Portugal only.")}</p>
      {([1, 2, 3] as const).map((ph) => (
        <Card key={ph}>
          <h2 className="font-display text-lg font-bold">{t(PHASES[ph])}</h2>
          <table className="mt-2 w-full text-sm"><thead><tr className="text-xs text-muted-foreground"><th className="py-1 text-start font-medium">{t("Measure")}</th><th className="text-end font-medium">{t("So far")}</th><th className="text-end font-medium">{t("Target")}</th><th className="hidden ps-4 text-start font-medium sm:table-cell">{t("Source")}</th></tr></thead>
            <tbody>{metrics.filter((m) => m.phase === ph).map((m) => {
              const hit = m.actual !== null && m.target !== null && (m.id === "cac" ? m.actual <= m.target : m.actual >= m.target);
              return <tr key={m.id} className="border-t border-border" data-testid={`metric-${m.id}`}><td className="py-2.5">{t(m.label)}</td><td className={`text-end font-semibold tabular-nums ${hit ? "text-emerald-700" : ""}`}>{show(m, m.actual)}{hit ? " ✓" : ""}</td><td className="text-end tabular-nums text-muted-foreground">{m.target === null ? "—" : m.id === "cac" ? t("under {amount}", { amount: show(m, m.target) }) : show(m, m.target)}</td><td className="hidden ps-4 text-muted-foreground sm:table-cell">{m.source === "records" ? t("Counted from records") : t("Logged by the team")}</td></tr>;
            })}</tbody></table>
        </Card>
      ))}
      <Card>
        <h2 className="font-display text-lg font-bold">{t("Add to the log")}</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t("What")}><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as LaunchKind, value: "" })} className={inputCls} data-testid="select-launch-kind">{LAUNCH_KINDS.map((k) => <option key={k.id} value={k.id}>{t(k.label)}</option>)}</select></Field>
          <Field label={t("Date")}><input type="date" max={today()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={inputCls} /></Field>
          <Field label={kind.value === "yesno" ? t("Would pay this price?") : kind.value === "score" ? t("Score, 1 to 10") : t("Amount in euros")}>{kind.value === "yesno"
            ? <select value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} className={inputCls}><option value="">{t("Not asked")}</option><option value="1">{t("Yes")}</option><option value="0">{t("No")}</option></select>
            : <input type="number" min={0} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} className={inputCls} data-testid="input-launch-value" />}</Field>
          <Field label={t("Note")}><input value={f.note} maxLength={500} onChange={(e) => setF({ ...f, note: e.target.value })} className={inputCls} placeholder={t("What did you learn? No personal details")} /></Field>
        </div>
        <ErrorNote error={error} /><div className="mt-3"><SmallButton tone="solid" disabled={pending} onClick={() => void save()} testId="button-launch-add">{t("Add")}</SmallButton></div>
        <ul className="mt-4 divide-y divide-border text-sm">{(st.launch ?? []).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 50).map((e) => { const k = LAUNCH_KINDS.find((x) => x.id === e.kind); return (
          <li key={e.id} className="flex items-center gap-3 py-2"><span className="flex-1">{fmtDate(e.date)} · {k ? t(k.label) : e.kind}{e.value !== undefined ? ` · ${k?.value === "money" ? eur(e.value) : k?.value === "yesno" ? (e.value ? t("Would pay") : t("Would not pay")) : e.value}` : ""}{e.note ? ` · ${e.note}` : ""}</span><button type="button" aria-label={t("Remove")} disabled={pending} onClick={() => act(() => actions.removeLaunchEntry(e.id), t("Removed"))} className="rounded-full p-2 text-muted-foreground hover:bg-muted"><Trash2 className="h-4 w-4" /></button></li>); })}</ul>
      </Card>
    </div>
  );
}

interface Lead { id: string; side: string; name: string; email: string; business: string; area: string; details: string; heard: string; status: string; note: string; createdAt: string }
const LEAD_STATUS: Record<string, string> = { new: msg("New"), contacted: msg("Contacted"), interviewed: msg("Interviewed"), joined: msg("Joined"), not_now: msg("Not now") };
export function LeadsPanel() {
  const [leads, setLeads] = useState<Lead[] | null>(null); const [error, setError] = useState<string | null>(null);
  const load = (p: Promise<{ leads?: Lead[]; error?: string }>) => p.then((r) => { if (r.leads) { setLeads(r.leads); setError(null); } else setError(r.error ? tm(r.error) : t("Couldn't load this.")); }).catch(() => setError(t("Couldn't load this.")));
  useEffect(() => { if (LIVE) void load(apiRequest("/admin/leads")); }, []);
  const change = (id: string, body: object) => load(apiRequest(`/admin/leads/${id}`, body));
  if (!LIVE) return <Card>{t("People who ask to join on inraf.com appear here.")}</Card>;
  const by = (leads ?? []).reduce<Record<string, number>>((a, l) => { if (l.heard) a[l.heard] = (a[l.heard] ?? 0) + 1; return a; }, {});
  return (
    <Card testId="panel-leads">
      <h2 className="font-display text-lg font-bold">{t("People who asked to join")}</h2>
      {Object.keys(by).length > 0 && <p className="mt-1 text-sm text-muted-foreground">{t("How they heard about us:")} {Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${t(LEAD_SOURCE_LABEL[k] ?? k)} ${n}`).join(" · ")}</p>}
      <ErrorNote error={error} />
      {leads && !leads.length && <p className="py-4 text-sm text-muted-foreground">{t("Nobody yet.")}</p>}
      <ul className="mt-2 divide-y divide-border">{(leads ?? []).map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
          <span className="min-w-0 flex-1"><b>{l.business}</b> <Pill tone="mute">{l.side === "shop" ? t("Shop") : t("Maker")}</Pill><br /><span className="text-muted-foreground">{l.name} · <a href={`mailto:${l.email}`} className="underline">{l.email}</a>{l.area ? ` · ${l.area}` : ""} · {fmtDate(l.createdAt)}</span></span>
          <select aria-label={t("Status")} value={l.status} onChange={(e) => void change(l.id, { status: e.target.value })} className={`${inputCls} w-auto`}>{Object.entries(LEAD_STATUS).map(([k, x]) => <option key={k} value={k}>{t(x)}</option>)}</select>
          <button type="button" aria-label={t("Delete {name}'s details", { name: l.name })} onClick={() => { if (window.confirm(t("Delete {name}'s details for good?", { name: l.name }))) void change(l.id, { remove: true }); }} className="rounded-full p-2 text-muted-foreground hover:bg-muted"><Trash2 className="h-4 w-4" /></button>
        </li>))}</ul>
    </Card>
  );
}
