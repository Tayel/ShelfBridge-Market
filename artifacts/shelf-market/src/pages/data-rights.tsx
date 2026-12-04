/**
 * /privacy/data-rights — ask InRaf for access to, correction, erasure or a copy of your personal data, or object to
 * how it is used. Each request gets a reference and a response date (one month), tracked by the InRaf team in the
 * admin console. Works signed in or out; signed-in people also see their earlier requests here.
 */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { CheckCircle2 } from "lucide-react";
import { Shell, PageTitle, PrimaryButton } from "@/components/shell";
import { Card, ErrorNote, Notice, Pill, inputCls } from "@/components/kit";
import { LIVE, apiRequest, useSession } from "@/lib/store";
import { COMPANY } from "@/lib/legal";
import { fmtDate } from "@/lib/util";
import { msg, t, tj, tm } from "@/i18n";
import { TranslationNotice } from "@/pages/legal";

const KINDS = [
  { id: "access", label: msg("See my data"), text: msg("A copy of the personal data InRaf holds about you and how it is used.") },
  { id: "rectification", label: msg("Correct my data"), text: msg("Fix something that is wrong or incomplete.") },
  { id: "erasure", label: msg("Delete my data"), text: msg("Erase your data. Records the law makes us keep (contracts, invoices, orders) stay until that period ends.") },
  { id: "portability", label: msg("Get a copy to take elsewhere"), text: msg("Your data in a common machine-readable file.") },
  { id: "objection", label: msg("Object or restrict"), text: msg("Stop or limit a particular use of your data.") },
] as const;
const STATUS: Record<string, string> = { received: msg("Received"), verifying: msg("Checking it's you"), "in-progress": msg("In progress"), completed: msg("Answered"), refused: msg("Refused (reason sent)") };

interface Mine { ref: string; kind: string; status: string; createdAt: string; dueAt: string; closedAt: string | null }

export default function DataRights() {
  const { me } = useSession();
  const [kind, setKind] = useState<string>("access");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [details, setDetails] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ ref: string; dueAt: string } | null>(null);
  const [mine, setMine] = useState<Mine[]>([]);

  useEffect(() => { if (me?.name) setName((n) => n || me.name); }, [me?.name]);
  const loadMine = () => { if (LIVE && me) void apiRequest<{ requests: Mine[] }>("/privacy/requests").then((r) => setMine(r.requests ?? [])).catch(() => {}); };
  useEffect(loadMine, [me?.id]);

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const r = await apiRequest<{ request?: { ref: string; dueAt: string } }>("/privacy/requests", { kind, name, email: me ? undefined : email, details, confirm });
      if (r.ok && r.request) { setDone(r.request); setDetails(""); setConfirm(false); loadMine(); }
      else setError(r.error ? tm(r.error) : t("Couldn't send the request."));
    } catch { setError(t("Couldn't reach InRaf. Please try again or email us.")); } finally { setBusy(false); }
  };

  return (
    <Shell title={t("Your data rights")} back="/privacy">
      <PageTitle title={t("Your data rights")} sub={t("Ask to see, correct, delete or take a copy of your personal data, or object to how we use it.")} />
      <div className="mx-auto mt-6 max-w-2xl space-y-4" data-testid="data-rights">
        <TranslationNotice />
        {!LIVE && <Notice tone="mute">{t("This demo keeps everything in your browser. On inraf.com this form sends your request to the InRaf team.")}</Notice>}
        {done ? (
          <Card testId="data-rights-done">
            <p className="flex items-center gap-2 font-display text-xl font-bold"><CheckCircle2 className="h-6 w-6 text-primary" />{t("Request {ref} received", { ref: done.ref })}</p>
            <p className="mt-2 text-sm text-muted-foreground">{tj("We will answer by {date}.", { date: <b className="text-foreground">{fmtDate(done.dueAt)}</b> })} {t("We may first ask you to confirm it's you, so we never give your data to someone else.")} {t("We reply to {email}.", { email: me?.email ?? email })}</p>
            <button className="mt-3 text-sm text-primary underline" onClick={() => setDone(null)} data-testid="button-data-rights-another">{t("Make another request")}</button>
          </Card>
        ) : (
          <Card className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-semibold">{t("What would you like us to do?")}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {KINDS.map((k) => (
                  <button key={k.id} type="button" onClick={() => setKind(k.id)} aria-pressed={kind === k.id} data-testid={`kind-${k.id}`}
                    className={`rounded-2xl border-2 p-3 text-start transition ${kind === k.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}>
                    <p className="text-sm font-semibold">{t(k.label)}</p><p className="mt-0.5 text-xs text-muted-foreground">{t(k.text)}</p>
                  </button>
                ))}
              </div>
            </div>
            <label className="block text-sm font-medium">{t("Your name")}<input className={`${inputCls} mt-1`} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} data-testid="input-dsr-name" /></label>
            {me ? <p className="text-sm text-muted-foreground">{tj("We'll reply to {email}, the email of the account you're signed in with.", { email: <b className="text-foreground">{me.email}</b> })}</p>
              : <label className="block text-sm font-medium">{t("Email we should reply to")}<input type="email" className={`${inputCls} mt-1`} value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} data-testid="input-dsr-email" />
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">{t("Use the email of your InRaf account if you have one: it helps us find your data and confirm it's you.")}</span></label>}
            <label className="block text-sm font-medium">{t("Details")} {kind === "rectification" ? "" : <span className="font-normal text-muted-foreground">{t("(optional)")}</span>}
              <textarea className={`${inputCls} mt-1 min-h-[96px]`} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={4000} placeholder={kind === "rectification" ? t("What is wrong and what it should say") : t("Anything that helps us, e.g. which store or order")} data-testid="input-dsr-details" />
            </label>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} data-testid="check-dsr-confirm" />{t("This request is about my own personal data. I understand InRaf may ask me to confirm my identity before answering.")}</label>
            <ErrorNote error={error} />
            <PrimaryButton disabled={!LIVE || busy || !confirm || !name.trim() || (!me && !email.trim())} onClick={() => void submit()} data-testid="button-dsr-submit">{busy ? t("Sending…") : t("Send request")}</PrimaryButton>
            <p className="text-xs text-muted-foreground">{t("We answer within one month. If a request is complex we may extend this once by up to two months and will tell you why.")} {tj("You can also write to {email}.", { email: <a className="underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a> })} {tj("See the {privacy} for how we use your data.", { privacy: <Link href="/privacy" className="underline">{t("Privacy Policy")}</Link> })}</p>
          </Card>
        )}
        {mine.length > 0 && (
          <Card testId="data-rights-mine">
            <p className="font-semibold">{t("Your requests")}</p>
            <div className="mt-2 divide-y divide-border">
              {mine.map((r) => (
                <div key={r.ref} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="font-mono text-xs">{r.ref}</span>
                  <span>{(() => { const k = KINDS.find((x) => x.id === r.kind); return k ? t(k.label) : r.kind; })()}</span>
                  <span className="text-xs text-muted-foreground">{r.closedAt ? t("sent {sent} · closed {closed}", { sent: fmtDate(r.createdAt), closed: fmtDate(r.closedAt) }) : t("sent {sent} · answer by {due}", { sent: fmtDate(r.createdAt), due: fmtDate(r.dueAt) })}</span>
                  <span className="ms-auto"><Pill tone={r.closedAt ? "good" : "mute"}>{STATUS[r.status] ? t(STATUS[r.status]) : r.status}</Pill></span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </Shell>
  );
}
