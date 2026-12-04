/**
 * Messages between makers and shops (Stage 2, switch `messaging`; server/messages.ts). Live site only: in the
 * browser demo there is nobody on the other side to write to.
 *   /messages             conversations
 *   /messages/:id         one conversation
 *   /messages?shop=<id>   start writing to a shop
 */
import { useEffect, useState } from "react";
import { Link, useLocation, useParams, useSearch } from "wouter";
import { Flag, Send } from "lucide-react";
import { Shell, PageTitle, PrimaryButton } from "@/components/shell";
import { Card, Empty, ErrorNote, Notice, Pill, SmallButton, inputCls } from "@/components/kit";
import { useFeature } from "@/hooks/use-feature";
import { LIVE, apiRequest, refresh, useSession, useStore } from "@/lib/store";
import { fmtTime } from "@/lib/util";
import { msg, t, tm } from "@/i18n";

interface ThreadItem { id: string; shopId: string; role: "maker" | "shop"; shopName: string; shopCity: string; makerName: string; lastAt: string; lastBody: string; lastFromMe: boolean; unread: number }
interface Msg { id: string; from: "maker" | "shop"; mine: boolean; body: string; at: string; reported: boolean }
interface Thread { id: string; shopId: string; role: "maker" | "shop" | "admin"; shopName: string; makerName: string; reviewing: boolean }

const MAX = 2000;
export const MESSAGE_TERMS = msg("Messages are kept on InRaf. The other side sees them, and the InRaf team may read a conversation to keep the marketplace safe and to meet its legal duties (for example if a message is reported). Don't send bank details, passwords or ID documents here.");

export default function Messages() {
  const feature = useFeature("messaging");
  const session = useSession();
  const [, go] = useLocation();
  if (!LIVE) return <Shell title={t("Messages")} back="/"><div className="mx-auto mt-16 max-w-md"><Empty title={t("Messages work on the live site")} text={t("In this demo there's nobody on the other side to write to.")} /></div></Shell>;
  if (!feature.on) return <Shell title={t("Messages")} back="/"><div className="mx-auto mt-16 max-w-md"><Empty title={t("Coming soon")} text={t("Messaging isn't open yet.")} /></div></Shell>;
  if (!session.me) return <Shell title={t("Messages")} back="/"><div className="mx-auto mt-16 max-w-md text-center"><Empty title={t("Sign in to see your messages")} /><PrimaryButton className="mt-4" onClick={() => go(`/signin?next=${encodeURIComponent("/messages")}`)} data-testid="button-messages-signin">{t("Sign in")}</PrimaryButton></div></Shell>;
  return <Inbox preview={feature.preview} />;
}

function Inbox({ preview }: { preview: boolean }) {
  const params = useParams<{ id?: string }>();
  const search = useSearch();
  const startShop = new URLSearchParams(search).get("shop");
  const st = useStore();
  const [, go] = useLocation();
  const [list, setList] = useState<ThreadItem[] | null>(null);
  const [agreed, setAgreed] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = () => void apiRequest<{ threads: ThreadItem[]; agreed: boolean }>("/messages").then((r) => { if (r.ok) { setList(r.threads); setAgreed(r.agreed); } else setError(r.error ?? msg("Couldn't load your messages.")); }).catch(() => setError(msg("Couldn't reach the server.")));
  useEffect(load, [params.id]);
  // Writing to a shop you already have a conversation with opens that conversation.
  const existing = startShop ? list?.find((th) => th.shopId === startShop && th.role === "maker") : undefined;
  useEffect(() => { if (existing) go(`/messages/${existing.id}`, { replace: true }); }, [existing?.id]);
  const newShop = startShop && !existing ? st.shops.find((s) => s.id === startShop) : undefined;
  const open = params.id;
  return (
    <Shell title={t("Messages")} back="/" wide>
      <PageTitle title={t("Messages")} sub={t("Conversations between makers and shops on InRaf.")} />
      <div className="mx-auto mt-6 max-w-6xl space-y-3">
        {preview && <Notice tone="info">{t("Preview: messaging is switched off for everyone else.")}</Notice>}
        <ErrorNote error={error} />
        <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
          <Card className={`${open || newShop ? "hidden lg:block" : ""} p-0`} testId="card-thread-list">
            {list === null ? <p className="p-5 text-sm text-muted-foreground">{t("Loading…")}</p> : list.length === 0 ? <div className="p-5"><Empty title={t("No conversations yet")} text={t("Write to a shop from its page.")} /></div> : (
              <ul className="divide-y divide-border">{list.map((th) => (
                <li key={th.id}><Link href={`/messages/${th.id}`} className={`block px-4 py-3 hover:bg-muted ${open === th.id ? "bg-muted" : ""}`} data-testid={`link-thread-${th.id}`}>
                  <div className="flex items-center gap-2"><b className="min-w-0 flex-1 truncate">{th.role === "maker" ? th.shopName : th.makerName}</b>{th.unread > 0 && <Pill tone="info">{th.unread}</Pill>}</div>
                  <p className="truncate text-xs text-muted-foreground">{th.role === "maker" ? t("Shop · {city}", { city: th.shopCity }) : t("Maker · about {shop}", { shop: th.shopName })}</p>
                  <p className="mt-0.5 truncate text-sm text-muted-foreground">{th.lastFromMe ? t("You: {text}", { text: th.lastBody }) : th.lastBody}</p>
                </Link></li>
              ))}</ul>
            )}
          </Card>
          <div>
            {open ? <Conversation id={open} agreed={agreed} onSent={load} /> : newShop ? <NewConversation shopId={newShop.id} shopName={newShop.name} agreed={agreed} onSent={(id) => { load(); go(`/messages/${id}`); }} /> : <Card className="hidden lg:block"><p className="text-sm text-muted-foreground">{t("Choose a conversation.")}</p></Card>}
          </div>
        </div>
      </div>
    </Shell>
  );
}

function Composer({ agreed, onSend, placeholder }: { agreed: boolean; onSend: (body: string, consent: boolean) => Promise<boolean>; placeholder: string }) {
  const [body, setBody] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); try { if (await onSend(body, consent)) setBody(""); } finally { setBusy(false); } };
  return (
    <div className="space-y-2">
      <textarea rows={3} maxLength={MAX} value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} className={inputCls} data-testid="input-message" />
      {!agreed && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" data-testid="checkbox-message-terms" /><span>{t(MESSAGE_TERMS)} <Link href="/privacy" className="underline">{t("Privacy Policy")}</Link> · <Link href="/terms" className="underline">{t("Terms, section 9")}</Link></span></label>}
      <div className="flex items-center gap-2">
        <span className="flex-1 text-xs text-muted-foreground">{body.length}/{MAX}</span>
        <PrimaryButton disabled={busy || !body.trim() || (!agreed && !consent)} onClick={() => void send()} data-testid="button-send-message"><Send className="h-4 w-4" />{t("Send")}</PrimaryButton>
      </div>
    </div>
  );
}

function NewConversation({ shopId, shopName, agreed, onSent }: { shopId: string; shopName: string; agreed: boolean; onSent: (id: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Card className="space-y-3" testId="card-new-conversation">
      <p className="font-display text-lg font-bold">{t("Write to {name}", { name: shopName })}</p>
      <p className="text-sm text-muted-foreground">{t("Ask about the shelf, the shop's customers, or how restocking works. The shop answers here.")}</p>
      <ErrorNote error={error} />
      <Composer agreed={agreed} placeholder={t("Hello, I make … and I'd like to know …")} onSend={async (body, consent) => {
        const r = await apiRequest<{ threadId: string }>("/messages", { shopId, body, consent });
        if (!r.ok) { setError(r.error ?? msg("Couldn't send.")); return false; }
        void refresh(); onSent(r.threadId); return true;
      }} />
    </Card>
  );
}

function Conversation({ id, agreed, onSent }: { id: string; agreed: boolean; onSent: () => void }) {
  const [data, setData] = useState<{ thread: Thread; messages: Msg[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => void apiRequest<{ thread: Thread; messages: Msg[] }>(`/messages/${id}`).then((r) => { if (r.ok) setData({ thread: r.thread, messages: r.messages }); else setError(r.error ?? msg("Couldn't open it.")); }).catch(() => setError(msg("Couldn't reach the server.")));
  useEffect(() => { setData(null); load(); const timer = setInterval(load, 20000); return () => clearInterval(timer); }, [id]);
  const report = async (m: Msg) => {
    const reason = window.prompt(t("What's wrong with this message? The InRaf team will look at it."));
    if (!reason) return;
    const r = await apiRequest("/messages/report", { messageId: m.id, reason });
    if (!r.ok) setError(r.error ?? msg("Couldn't report it.")); else load();
  };
  if (!data) return <Card><ErrorNote error={error} />{!error && <p className="text-sm text-muted-foreground">{t("Loading…")}</p>}</Card>;
  const th = data.thread;
  const other = th.role === "maker" ? th.shopName : th.makerName;
  return (
    <Card className="space-y-4" testId="card-conversation">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/messages" className="text-sm underline lg:hidden">{t("All")}</Link>
        <p className="font-display min-w-0 flex-1 text-lg font-bold">{th.role === "admin" ? `${th.makerName} ↔ ${th.shopName}` : other}</p>
        <Link href={`/explore/${th.shopId}`} className="text-sm underline">{t("Shop page")}</Link>
      </div>
      {th.reviewing && <Notice tone="warn">{t("You're reading this as the InRaf team. Opening it was logged.")}</Notice>}
      <ErrorNote error={error} />
      <ul className="max-h-[55vh] space-y-2 overflow-y-auto" data-testid="list-messages">
        {data.messages.map((m) => (
          <li key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`} data-testid={`message-${m.id}`}>
            <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${m.mine ? "bg-foreground text-background" : "bg-muted"}`}>
              {th.role === "admin" && <p className="text-[11px] font-semibold opacity-70">{m.from === "maker" ? th.makerName : th.shopName}</p>}
              <p className="whitespace-pre-line break-words">{m.body}</p>
              <p className="mt-1 flex items-center gap-2 text-[11px] opacity-60">{fmtTime(m.at)}{m.reported && <span>· {t("reported")}</span>}
                {!m.mine && !m.reported && th.role !== "admin" && <button type="button" onClick={() => void report(m)} className="inline-flex items-center gap-0.5 underline" data-testid={`button-report-${m.id}`}><Flag className="h-3 w-3" />{t("Report")}</button>}</p>
            </div>
          </li>
        ))}
      </ul>
      {th.role !== "admin" && <Composer agreed={agreed} placeholder={t("Write to {name}…", { name: other })} onSend={async (body, consent) => {
        const r = await apiRequest("/messages", { threadId: th.id, body, consent });
        if (!r.ok) { setError(r.error ?? msg("Couldn't send.")); return false; }
        setError(null); load(); onSent(); return true;
      }} />}
    </Card>
  );
}

interface Reported { id: string; threadId: string; shopName: string; makerName: string; from: string; body: string; at: string; reportedAt: string; reason: string; reviewedAt: string | null; reviewedBy: string | null }

/** Admin console: messages reported by the person they were sent to. */
export function AdminMessagesPanel() {
  const [rows, setRows] = useState<Reported[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => void apiRequest<{ reports: Reported[] }>("/admin/messages").then((r) => { if (r.ok) setRows(r.reports); else setError(r.error ?? msg("Couldn't load.")); }).catch(() => setError(msg("Couldn't reach the server.")));
  useEffect(load, []);
  const review = async (id: string) => { const r = await apiRequest(`/admin/messages/${id}`, {}); if (!r.ok) setError(r.error ?? msg("Couldn't save.")); else load(); };
  return (
    <div className="space-y-4">
      <Notice>{t("Messages appear here only when the person they were sent to reports them. Opening a whole conversation is logged in the action log.")}</Notice>
      <ErrorNote error={error} />
      {rows === null ? <p className="text-sm text-muted-foreground">{t("Loading…")}</p> : rows.length === 0 ? <Empty title={t("No reported messages")} /> : rows.map((r) => (
        <Card key={r.id} className="space-y-2" testId={`row-reported-${r.id}`}>
          <div className="flex flex-wrap items-center gap-2 text-sm"><b className="min-w-0 flex-1">{r.makerName} ↔ {r.shopName}</b><Pill tone={r.reviewedAt ? "good" : "warn"}>{r.reviewedAt ? t("reviewed") : t("to review")}</Pill></div>
          <p className="rounded-2xl bg-muted px-4 py-2 text-sm"><span className="text-xs text-muted-foreground">{r.from === "maker" ? t("From the maker · {time}", { time: fmtTime(r.at) }) : r.from === "shop" ? t("From the shop · {time}", { time: fmtTime(r.at) }) : `${r.from} · ${fmtTime(r.at)}`}</span><br />{r.body}</p>
          <p className="text-sm">{t("Reported {time}: {reason}", { time: fmtTime(r.reportedAt), reason: r.reason })}</p>
          {r.reviewedAt && <p className="text-xs text-muted-foreground">{t("Reviewed {time} by {name}", { time: fmtTime(r.reviewedAt), name: r.reviewedBy })}</p>}
          <div className="flex gap-2"><Link href={`/messages/${r.threadId}`} className="text-sm underline" data-testid={`link-reported-thread-${r.id}`}>{t("Open the conversation")}</Link>
            {!r.reviewedAt && <SmallButton onClick={() => void review(r.id)} testId={`button-reviewed-${r.id}`}>{t("Mark reviewed")}</SmallButton>}</div>
        </Card>
      ))}
    </div>
  );
}
