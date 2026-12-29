/**
 * Sends notices by email (Resend). An action writes what to send into a queue and then sends it; if that fails, the
 * next alert to the same person or the daily job tries again. Email problems never fail or undo the action itself.
 * EMAIL_ALERTS=off stops all sending without a new release.
 */
import crypto from "node:crypto";
import { q } from "./db";
import { recordError } from "./errors";
import { type Me, adminEmails } from "./auth";
import { alertEmail, emailWhen } from "../src/lib/alerts";
import { type Locale, addDict, hasDict, isLocale } from "../src/i18n/core";
import type { Notice, State } from "../src/lib/types";

/** The queue holds only which notice goes to whom, never the text: that stays in the marketplace record. */
export const ALERTS_SCHEMA = `
create table if not exists email_prefs (
  user_id text primary key references users(id) on delete cascade, alerts boolean not null default true, lang text,
  stop_token text unique not null, updated_at timestamptz not null default now()
);
create table if not exists email_outbox (
  id bigserial primary key, user_id text not null references users(id) on delete cascade, notice_id text not null,
  daily boolean not null default false, created_at timestamptz not null default now(), claimed_at timestamptz,
  tries int not null default 0, done_at timestamptz, result text, unique (user_id, notice_id)
);
create table if not exists email_alerts_start (one boolean primary key default true check (one), at timestamptz not null default now());
create index if not exists email_outbox_open_idx on email_outbox (user_id) where done_at is null;
`;
let made: Promise<unknown> | null = null;
const ready = () => (made ??= q(ALERTS_SCHEMA).then(() => q("insert into email_alerts_start default values on conflict do nothing")).catch((e) => { made = null; throw e; }));

const MAX_TRIES = 5, KEEP_DAYS = 90, GIVE_UP_DAYS = 3, BATCH = 100;
const on = () => !!process.env.RESEND_API_KEY && process.env.EMAIL_ALERTS !== "off";

const DICTS = { ar: () => import("../src/i18n/locales/ar"), tr: () => import("../src/i18n/locales/tr"), pt: () => import("../src/i18n/locales/pt") };
async function load(l: Locale) { if (l !== "en" && !hasDict(l)) addDict(l, (await DICTS[l]()).default); }

// ---------------------------------------------------------------- choices

const newToken = () => crypto.randomBytes(24).toString("base64url");

/** Remembers the language someone uses the site in, so their emails come in it. Never fails the request. */
export async function rememberLanguage(me: Me | null, lang: unknown) {
  if (!me || !isLocale(lang)) return;
  try {
    await ready();
    await q("insert into email_prefs (user_id, lang, stop_token) values ($1, $2, $3) on conflict (user_id) do update set lang = excluded.lang where email_prefs.lang is distinct from excluded.lang", [me.id, lang, newToken()]);
  } catch (e) { console.error("[alerts] language not saved", e); }
}

export async function alertsOn(me: Me) {
  await ready();
  return (await q<{ alerts: boolean }>("select alerts from email_prefs where user_id = $1", [me.id])).rows[0]?.alerts ?? true;
}
export async function setAlerts(me: Me, value: boolean) {
  await ready();
  await q("insert into email_prefs (user_id, alerts, stop_token) values ($1, $2, $3) on conflict (user_id) do update set alerts = excluded.alerts, updated_at = now()", [me.id, value, newToken()]);
  return value;
}
/** From the link in an email, without signing in. Says the same whether or not the token is known. */
export async function stopByToken(token: string) {
  await ready();
  if (/^[\w-]{20,64}$/.test(token)) await q("update email_prefs set alerts = false, updated_at = now() where stop_token = $1", [token]);
}

// ---------------------------------------------------------------- queue

/** `skip`: whoever did it doesn't need an email about it; it is written down so the daily catch-up leaves it alone too. */
async function enqueue(notices: Notice[], skip?: string) {
  const due = notices.filter(emailWhen);
  // A notice for the team has no names on it: it goes to every team member who has signed in at least once.
  const team = due.some((n) => n.role === "admin") ? (await q<{ id: string }>("select id from users where lower(email) = any($1)", [adminEmails()])).rows.map((r) => r.id) : [];
  const rows = due.flatMap((n) => (n.role === "admin" ? team : (n.userIds ?? []).filter((u) => u.startsWith("u:")).map((u) => u.slice(2))).map((user) => ({ user, id: n.id, daily: emailWhen(n) === "daily" })));
  if (!rows.length) return [];
  await q(`insert into email_outbox (user_id, notice_id, daily, done_at, result)
    select t.u, t.n, t.d, case when t.u = $4 then now() end, case when t.u = $4 then 'own action' end
      from unnest($1::text[], $2::text[], $3::bool[]) as t(u, n, d) join users on users.id = t.u
    on conflict (user_id, notice_id) do nothing`, [rows.map((r) => r.user), rows.map((r) => r.id), rows.map((r) => r.daily), skip ?? ""]);
  return [...new Set(rows.filter((r) => r.user !== skip && !r.daily).map((r) => r.user))];
}

interface Mail { ids: string[]; to: string; subject: string; text: string; html: string; stop: string }
async function post(path: string, body: unknown, key: string) {
  return fetch(`https://api.resend.com${path}`, {
    method: "POST", signal: AbortSignal.timeout(5000), body: JSON.stringify(body),
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": key },
  });
}
const finish = (ids: string[], result: string) => q("update email_outbox set done_at = now(), result = $2 where id = any($1::bigint[])", [ids, result]);

/** Sends what is waiting. `users`: only these people, and not their daily summaries. */
async function flush(state: State, site: string, users: string[] | null) {
  let sent = 0;
  for (let round = 0; round < 10; round++) {
    // Claiming first means two requests at the same moment never send the same thing twice.
    const rows = (await q<{ id: string; user_id: string; notice_id: string }>(`
      update email_outbox set claimed_at = now(), tries = tries + 1 where id in (
        select id from email_outbox where done_at is null and tries < ${MAX_TRIES} and created_at > now() - interval '${GIVE_UP_DAYS} days'
          and (claimed_at is null or claimed_at < now() - interval '10 minutes') and ($1::text[] is null or (user_id = any($1) and not daily))
          and user_id in (select user_id from email_outbox where done_at is null and ($1::text[] is null or user_id = any($1)) group by user_id order by min(id) limit ${BATCH})
        order by id limit 1000 for update skip locked) returning id, user_id, notice_id`, [users])).rows;
    if (!rows.length) break;
    const ids = [...new Set(rows.map((r) => r.user_id))];
    await q("insert into email_prefs (user_id, stop_token) select t.u, t.k from unnest($1::text[], $2::text[]) as t(u, k) on conflict (user_id) do nothing", [ids, ids.map(newToken)]);
    const people = new Map((await q<{ id: string; email: string; alerts: boolean; lang: string | null; stop_token: string }>("select u.id, u.email, p.alerts, p.lang, p.stop_token from users u join email_prefs p on p.user_id = u.id where u.id = any($1)", [ids])).rows.map((r) => [r.id, r]));
    const notices = new Map(state.notifications.map((n) => [n.id, n]));
    const mails: Mail[] = [];
    for (const id of ids) {
      const own = rows.filter((r) => r.user_id === id).sort((a, b) => Number(a.id) - Number(b.id)), p = people.get(id);
      const live = own.filter((r) => notices.has(r.notice_id)), gone = own.filter((r) => !notices.has(r.notice_id));
      if (gone.length) await finish(gone.map((r) => r.id), "notice gone");
      if (!p || !p.alerts) { if (live.length) await finish(live.map((r) => r.id), "switched off"); continue; }
      if (!live.length) continue;
      const lang: Locale = isLocale(p.lang) ? p.lang : "en";
      await load(lang);
      const stop = `${site}/notifications?stop=${p.stop_token}`;
      mails.push({ ids: live.map((r) => r.id), to: p.email, stop: `${site}/api/alerts/stop?token=${p.stop_token}`, ...alertEmail(lang, live.map((r) => notices.get(r.notice_id)!), site, stop) });
    }
    if (!mails.length) continue;
    const from = process.env.EMAIL_FROM || "InRaf <login@inraf.com>";
    const body = (m: Mail) => ({ from, to: [m.to], subject: m.subject, text: m.text, html: m.html, headers: { "List-Unsubscribe": `<${m.stop}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
    const keyOf = (l: Mail[]) => `alerts-${crypto.createHash("sha256").update(l.flatMap((m) => m.ids).join(",")).digest("hex").slice(0, 40)}`;
    const send = async (l: Mail[]) => {
      const r = await post(l.length === 1 ? "/emails" : "/emails/batch", l.length === 1 ? body(l[0]!) : l.map(body), keyOf(l));
      if (r.ok) { await finish(l.flatMap((m) => m.ids), "sent"); sent += l.length; }
      return r.status;
    };
    const status = await send(mails);
    if (status < 300) continue;
    // One bad address fails a whole batch: send those one by one, a few at most, so the others still go out.
    let bad = status;
    if (mails.length > 1 && (status === 400 || status === 422)) { bad = 0; for (const m of mails.slice(0, 20)) { const one = await send([m]); if (one >= 300) bad = one; } }
    if (bad) { await recordError({ source: "server", message: `Email alerts: the email service answered ${bad}`, path: "/alerts" }); break; }
  }
  return sent;
}

/** After an action: email the other people it concerns. Never throws. */
export async function sendAlerts(state: State, fresh: Notice[], site: () => string, me: Me | null) {
  if (!on() || !fresh.some(emailWhen)) return;
  try {
    await ready();
    const users = await enqueue(fresh, me?.id);
    if (users.length) await flush(state, site(), users);
  } catch (e) { await recordError({ source: "server", message: `Email alerts: ${e instanceof Error ? e.message : String(e)}`, path: "/alerts" }); }
}

/** Once a day: reminders, the day's sales, and anything that didn't go out before. Never throws. */
export async function sendDailyAlerts(state: State, site: () => string) {
  if (!on()) return 0;
  try {
    await ready();
    // Notices from before alerts existed are never emailed (reminders are always made by this job, just now).
    const since = new Date((await q<{ at: Date }>("select greatest(at, now() - interval '2 days') as at from email_alerts_start")).rows[0]!.at).getTime();
    await enqueue(state.notifications.filter((n) => Date.parse(n.at) >= since || (n.id.startsWith("rem-") && Date.parse(n.at) >= Date.now() - 86_400_000)));
    const sent = await flush(state, site(), null);
    await q(`delete from email_outbox where created_at < now() - interval '${KEEP_DAYS} days'`);
    return sent;
  } catch (e) { await recordError({ source: "server", message: `Email alerts (daily): ${e instanceof Error ? e.message : String(e)}`, path: "/alerts" }); return 0; }
}
