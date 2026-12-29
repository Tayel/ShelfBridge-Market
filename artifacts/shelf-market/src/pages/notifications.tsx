import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Shell, PageTitle, PrimaryButton } from "@/components/shell";
import { Card, Empty, ErrorNote, Notice, SmallButton, Tabs } from "@/components/kit";
import { LIVE, apiRequest, useSession, useStore } from "@/lib/store";
import { actions } from "@/lib/actions";
import { ROLE_LABEL } from "@/lib/ops";
import { fmtTime } from "@/lib/util";
import type { Role } from "@/lib/types";
import { t, tm } from "@/i18n";

/** Whether InRaf also emails these updates. Also where the "stop" link in an email lands, signed in or not. */
function EmailAlerts() {
  const { me } = useSession();
  const [, go] = useLocation();
  const token = new URLSearchParams(useSearch()).get("stop");
  const [on, setOn] = useState<boolean | null>(null);
  const [stopped, setStopped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!me) return;
    let here = true;
    void apiRequest<{ on?: boolean }>("/me/alerts").then((r) => { if (here && r.ok) setOn(!!r.on); }).catch(() => undefined);
    return () => { here = false; };
  }, [me?.id, stopped]);
  const run = async (path: string, body: object, done: (r: { on?: boolean }) => void) => {
    setBusy(true); setError(null);
    try { const r = await apiRequest<{ on?: boolean }>(path, body); if (r.ok) done(r); else setError(tm(r.error) || t("Couldn't save.")); } catch { setError(t("Couldn't save.")); }
    setBusy(false);
  };
  if (stopped) return <Notice testId="alerts-stopped">{t("Done. We won't email you about updates any more. You still see them here, and you can turn the emails back on when you sign in.")}</Notice>;
  if (token) return (
    <Card className="space-y-3" testId="card-stop-alerts">
      <p className="font-display text-lg font-bold">{t("Stop email alerts?")}</p>
      <p className="text-sm text-muted-foreground">{t("You won't get emails about requests, payments, stock or sales. Sign-in links still arrive.")}</p>
      <ErrorNote error={error} />
      <PrimaryButton disabled={busy} onClick={() => void run(`/alerts/stop?token=${encodeURIComponent(token)}`, {}, () => { setStopped(true); go("/notifications", { replace: true }); })} data-testid="button-stop-alerts">{t("Stop these emails")}</PrimaryButton>
    </Card>
  );
  if (!me || on === null) return null;
  return (
    <Card testId="card-alerts">
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" checked={on} disabled={busy} onChange={(e) => void run("/me/alerts", { on: e.target.checked }, (r) => setOn(!!r.on))} className="mt-1 h-5 w-5 shrink-0 accent-[hsl(var(--primary))]" data-testid="check-alerts" />
        <span><span className="block font-medium">{me.isAdmin ? t("Email me about my shops and shelves, and what needs the InRaf team") : t("Email me about my shops and shelves")}</span><span className="block text-sm text-muted-foreground">{t("Requests, payments due or late, low stock and problems straight away. Sales once a day. Sent to {email}.", { email: me.email })}</span></span>
      </label>
      <ErrorNote error={error} />
    </Card>
  );
}

export default function Notifications() {
  const st = useStore();
  const [role, setRole] = useState<string>(st.role);
  const list = st.notifications.filter((n) => n.role === role).slice().reverse();
  const unread = (r: Role) => st.notifications.filter((n) => n.role === r && !n.read).length;
  return (
    <Shell title={t("Notifications")} back="/">
      <PageTitle title={t("Notifications")} sub={LIVE ? t("Updates about your stores, shelves, contracts and orders.") : t("Created by actions in this demo.")}>
        <Tabs value={role} onChange={setRole} options={(Object.keys(ROLE_LABEL) as Role[]).map((r) => ({ id: r, label: t(ROLE_LABEL[r]), count: unread(r) }))} />
      </PageTitle>
      <div className="mx-auto mt-6 max-w-2xl space-y-3">
        {LIVE ? <EmailAlerts /> : <Notice tone="mute">{t("In-app only. Email, SMS and messaging apps are not connected in this demo.")}</Notice>}
        {list.length > 0 && <div className="flex justify-end"><SmallButton onClick={() => actions.markRead(role as Role)} testId="button-mark-all">{t("Mark all read")}</SmallButton></div>}
        {list.length === 0 && <Empty title={t("All quiet")} text={t("Nothing for this role yet.")} />}
        {list.map((n) => (
          <div key={n.id} className={`flex items-start gap-3 rounded-3xl border p-4 ${n.read ? "border-border" : "border-primary/40 bg-primary/5"}`} data-testid={`row-notification-${n.id}`}>
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-muted" : "bg-primary"}`} />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{tm(n.title)}</p>
              <p className="text-sm text-muted-foreground">{tm(n.body)}</p>
              <p className="mt-1 text-xs text-muted-foreground">{fmtTime(n.at)}</p>
            </div>
            <div className="flex flex-col items-end gap-1">
              {n.link && <Link href={n.link} onClick={() => actions.markRead(role as Role, n.id)} className="text-sm text-primary underline" data-testid={`link-notification-${n.id}`}>{t("Open")}</Link>}
              {!n.read && <button onClick={() => actions.markRead(role as Role, n.id)} className="text-xs text-muted-foreground hover:text-foreground" data-testid={`button-read-${n.id}`}>{t("Mark read")}</button>}
            </div>
          </div>
        ))}
      </div>
    </Shell>
  );
}
