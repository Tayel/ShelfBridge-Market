/**
 * Messaging between makers and shops (Stage 2, switch `messaging`). Kept in its own tables, not in the shared
 * marketplace document, so a conversation is only ever sent to its two participants (and, for safety and
 * compliance reviews, the InRaf team, whose every opening of a conversation is logged).
 *
 * Rules:
 *  - A signed-in maker starts a conversation with an approved shop that has an owner account; the shop replies.
 *    One conversation per maker and shop.
 *  - Before their first message, each person agrees that messages are stored and may be reviewed by InRaf.
 *  - Limits: 2,000 characters a message, 30 messages an hour, 10 new conversations a day per account.
 *  - Either side can report a message; reports go to Admin → Messages.
 *  - Accounts the MLRO has frozen get the same neutral refusal as everywhere else.
 *  - Deleting an account deletes its conversations (foreign keys cascade), as an erasure request needs.
 */
import { HttpError, changeState, logAction, q } from "./db";
import type { Me } from "./auth";
import { holderIdOf } from "./auth";
import { featureOn } from "../src/lib/features";
import { isListed } from "../src/lib/units";
import { uid, nowIso } from "../src/lib/util";
import type { State } from "../src/lib/types";

export const MESSAGES_SCHEMA = `
create table if not exists msg_threads (
  id text primary key, shop_id text not null,
  maker_user_id text not null references users(id) on delete cascade,
  owner_user_id text not null references users(id) on delete cascade,
  created_at timestamptz not null default now(), last_at timestamptz not null default now(),
  unique (shop_id, maker_user_id)
);
create index if not exists msg_threads_owner_idx on msg_threads (owner_user_id, last_at);
create index if not exists msg_threads_maker_idx on msg_threads (maker_user_id, last_at);
create table if not exists msg_messages (
  id bigserial primary key, thread_id text not null references msg_threads(id) on delete cascade,
  sender_user_id text not null, body text not null, created_at timestamptz not null default now(),
  reported_at timestamptz, reported_by text, report_reason text, reviewed_at timestamptz, reviewed_by text
);
create index if not exists msg_messages_thread_idx on msg_messages (thread_id, id);
create index if not exists msg_messages_sender_idx on msg_messages (sender_user_id, created_at);
create index if not exists msg_messages_reported_idx on msg_messages (reported_at) where reported_at is not null;
create table if not exists msg_reads (
  thread_id text not null references msg_threads(id) on delete cascade, user_id text not null,
  read_at timestamptz not null default now(), primary key (thread_id, user_id)
);
alter table users add column if not exists messaging_terms_at timestamptz;
`;
let made: Promise<unknown> | null = null;
const ready = () => (made ??= q(MESSAGES_SCHEMA).catch((e) => { made = null; throw e; }));

export const MAX_BODY = 2000;
const PER_HOUR = 30;
const NEW_PER_DAY = 10;

const cleanBody = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim() : "");

function available(s: State, me: Me | null): Me {
  if (!me) throw new HttpError(401, "Sign in to send messages.", "auth");
  if (!featureOn(s, "messaging") && !me.isAdmin) throw new HttpError(403, "Messaging isn't available yet.");
  return me;
}

interface ThreadRow { id: string; shop_id: string; maker_user_id: string; owner_user_id: string; created_at: Date; last_at: Date }
const iso = (d: Date | string | null) => (d instanceof Date ? d.toISOString() : d);

/** Name each side sees for the other: the shop's name for the maker, the maker's brand or name for the shop. */
function labels(s: State, t: ThreadRow) {
  const shop = s.shops.find((x) => x.id === t.shop_id);
  const maker = s.holders.find((h) => h.id === holderIdOf(t.maker_user_id));
  return { shopName: shop?.name ?? "A shop", shopCity: shop?.city ?? "", makerName: maker?.profile?.published ? maker.profile.brand : maker?.name ?? "A maker" };
}

/** My conversations, newest first, with the last message and how many I haven't read. */
export async function listThreads(s: State, me: Me | null) {
  const m = available(s, me);
  await ready();
  const r = await q<ThreadRow & { last_body: string | null; last_sender: string | null; unread: string }>(`
    select t.*, lm.body as last_body, lm.sender_user_id as last_sender,
      (select count(*) from msg_messages x where x.thread_id = t.id and x.sender_user_id <> $1
         and x.created_at > coalesce((select read_at from msg_reads r where r.thread_id = t.id and r.user_id = $1), 'epoch')) as unread
    from msg_threads t
    left join lateral (select body, sender_user_id from msg_messages where thread_id = t.id order by id desc limit 1) lm on true
    where t.maker_user_id = $1 or t.owner_user_id = $1
    order by t.last_at desc limit 200`, [m.id]);
  const terms = await q<{ messaging_terms_at: Date | null }>("select messaging_terms_at from users where id = $1", [m.id]);
  return {
    agreed: !!terms.rows[0]?.messaging_terms_at,
    threads: r.rows.map((t) => ({
      id: t.id, shopId: t.shop_id, role: t.maker_user_id === m.id ? "maker" as const : "shop" as const, ...labels(s, t),
      lastAt: iso(t.last_at), lastBody: (t.last_body ?? "").slice(0, 140), lastFromMe: t.last_sender === m.id, unread: Number(t.unread),
    })),
  };
}

async function threadFor(id: string) {
  const t = (await q<ThreadRow>("select * from msg_threads where id = $1", [id])).rows[0];
  if (!t) throw new HttpError(404, "Conversation not found.");
  return t;
}

/** One conversation. Participants mark it read; the InRaf team can open any, and each opening is logged. */
export async function getThread(s: State, me: Me | null, id: string) {
  const m = available(s, me);
  await ready();
  const t = await threadFor(id);
  const party = t.maker_user_id === m.id || t.owner_user_id === m.id;
  if (!party && !m.isAdmin) throw new HttpError(404, "Conversation not found.");
  if (!party) await logAction(m.email, `messages.open:${t.id}`, true);
  const msgs = await q<{ id: string; sender_user_id: string; body: string; created_at: Date; reported_at: Date | null }>(
    "select id, sender_user_id, body, created_at, reported_at from msg_messages where thread_id = $1 order by id", [t.id]);
  if (party) await q("insert into msg_reads (thread_id, user_id, read_at) values ($1, $2, now()) on conflict (thread_id, user_id) do update set read_at = now()", [t.id, m.id]);
  const side = (u: string) => (u === t.maker_user_id ? "maker" : "shop");
  return {
    thread: { id: t.id, shopId: t.shop_id, role: party ? (t.maker_user_id === m.id ? "maker" : "shop") : "admin", ...labels(s, t), reviewing: !party },
    messages: msgs.rows.map((x) => ({ id: String(x.id), from: side(x.sender_user_id), mine: x.sender_user_id === m.id, body: x.body, at: iso(x.created_at), reported: !!x.reported_at })),
  };
}

/** Send a message: start a conversation with a shop (`shopId`) or reply in one (`threadId`). */
export async function sendMessage(s: State, me: Me | null, body: Record<string, unknown>, frozen: Set<string>) {
  const m = available(s, me);
  await ready();
  if (frozen.has(m.id)) return { ok: false as const, error: "We couldn't complete that just now. Please try again later or contact support." };
  const text = cleanBody(body.body);
  if (!text) throw new HttpError(400, "Write a message first.");
  if (text.length > MAX_BODY) throw new HttpError(400, `Keep a message under ${MAX_BODY} characters.`);

  const terms = (await q<{ messaging_terms_at: Date | null }>("select messaging_terms_at from users where id = $1", [m.id])).rows[0];
  if (!terms?.messaging_terms_at) {
    if (body.consent !== true) throw new HttpError(400, "Please agree to how messages are kept before sending.", "consent");
    await q("update users set messaging_terms_at = now() where id = $1", [m.id]);
  }
  const recent = await q<{ n: string }>("select count(*) as n from msg_messages where sender_user_id = $1 and created_at > now() - interval '1 hour'", [m.id]);
  if (Number(recent.rows[0].n) >= PER_HOUR) throw new HttpError(429, "You've sent a lot of messages in the last hour. Please wait a little.");

  let t: ThreadRow;
  if (typeof body.threadId === "string" && body.threadId) {
    t = await threadFor(body.threadId);
    if (t.maker_user_id !== m.id && t.owner_user_id !== m.id) throw new HttpError(404, "Conversation not found.");
  } else {
    const shop = s.shops.find((x) => x.id === body.shopId);
    if (!shop || (!isListed(shop) && !m.isAdmin)) throw new HttpError(404, "Store not found.");
    if (!shop.ownerUserId) throw new HttpError(400, "This shop can't receive messages yet.");
    if (shop.ownerUserId === m.id) throw new HttpError(400, "This is your own shop.");
    const existing = (await q<ThreadRow>("select * from msg_threads where shop_id = $1 and maker_user_id = $2", [shop.id, m.id])).rows[0];
    if (existing) t = existing;
    else {
      const today = await q<{ n: string }>("select count(*) as n from msg_threads where maker_user_id = $1 and created_at > now() - interval '1 day'", [m.id]);
      if (Number(today.rows[0].n) >= NEW_PER_DAY) throw new HttpError(429, "You've started a lot of conversations today. Please continue tomorrow.");
      t = (await q<ThreadRow>("insert into msg_threads (id, shop_id, maker_user_id, owner_user_id) values ($1, $2, $3, $4) on conflict (shop_id, maker_user_id) do update set last_at = msg_threads.last_at returning *",
        [uid("thr"), shop.id, m.id, shop.ownerUserId])).rows[0];
    }
  }
  const to = t.maker_user_id === m.id ? t.owner_user_id : t.maker_user_id;
  // One notice per batch of unread messages, so a busy conversation doesn't flood the notifications page.
  const waiting = await q<{ n: string }>(`select count(*) as n from msg_messages x where x.thread_id = $1 and x.sender_user_id <> $2
    and x.created_at > coalesce((select read_at from msg_reads r where r.thread_id = $1 and r.user_id = $2), 'epoch')`, [t.id, to]);
  await q("insert into msg_messages (thread_id, sender_user_id, body) values ($1, $2, $3)", [t.id, m.id, text]);
  await q("update msg_threads set last_at = now() where id = $1", [t.id]);
  await q("insert into msg_reads (thread_id, user_id, read_at) values ($1, $2, now()) on conflict (thread_id, user_id) do update set read_at = now()", [t.id, m.id]);
  if (Number(waiting.rows[0].n) === 0) {
    const l = labels(s, t);
    const fromName = t.maker_user_id === m.id ? l.makerName : l.shopName;
    await changeState((d) => {
      d.notifications.push({ id: uid("ntf"), at: nowIso(), role: t.maker_user_id === m.id ? "owner" : "holder", title: "New message", body: `${fromName} wrote to you on InRaf.`, link: `/messages/${t.id}`, read: false, userIds: [`u:${to}`] });
    });
  }
  return { ok: true as const, threadId: t.id };
}

/** Report a message to the InRaf team. Only the person it was sent to can report it. */
export async function reportMessage(s: State, me: Me | null, body: Record<string, unknown>) {
  const m = available(s, me);
  await ready();
  const id = String(body.messageId ?? "");
  if (!/^\d+$/.test(id)) throw new HttpError(400, "Invalid message.");
  const reason = cleanBody(body.reason).slice(0, 500);
  if (reason.length < 3) throw new HttpError(400, "Say briefly what's wrong with it.");
  const r = await q(`update msg_messages x set reported_at = now(), reported_by = $2, report_reason = $3
    from msg_threads t where x.id = $1 and t.id = x.thread_id and x.sender_user_id <> $2 and (t.maker_user_id = $2 or t.owner_user_id = $2) and x.reported_at is null`, [id, m.id, reason]);
  if (!r.rowCount) throw new HttpError(404, "Message not found, or already reported.");
  await logAction(m.email, "messages.report", true);
  return { ok: true };
}

/** Reported messages for the InRaf team. */
export async function reportedMessages(s: State) {
  await ready();
  const r = await q<ThreadRow & { message_id: string; body: string; sender_user_id: string; created_at: Date; reported_at: Date; report_reason: string; reviewed_at: Date | null; reviewed_by: string | null; thread_id: string }>(`
    select x.id as message_id, x.body, x.sender_user_id, x.created_at, x.reported_at, x.report_reason, x.reviewed_at, x.reviewed_by, t.*, t.id as thread_id
    from msg_messages x join msg_threads t on t.id = x.thread_id where x.reported_at is not null order by x.reviewed_at nulls first, x.reported_at desc limit 200`);
  return r.rows.map((x) => ({
    id: String(x.message_id), threadId: x.thread_id, ...labels(s, x), from: x.sender_user_id === x.maker_user_id ? "maker" : "shop",
    body: x.body, at: iso(x.created_at), reportedAt: iso(x.reported_at), reason: x.report_reason, reviewedAt: iso(x.reviewed_at), reviewedBy: x.reviewed_by,
  }));
}

export async function markReviewed(admin: Me, id: string) {
  await ready();
  if (!/^\d+$/.test(id)) throw new HttpError(400, "Invalid message.");
  const r = await q("update msg_messages set reviewed_at = now(), reviewed_by = $2 where id = $1 and reported_at is not null", [id, admin.email]);
  if (!r.rowCount) throw new HttpError(404, "Report not found.");
  await logAction(admin.email, "messages.reviewed", true);
}
