/**
 * Error alerts. Every unexpected server error (a 500) and every crash in a visitor's browser is written to
 * `app_errors`, grouped by kind, and the InRaf team gets an email the first time a kind of error appears, or when
 * it comes back after being marked fixed. Admin → Errors lists them.
 *
 * Rules:
 *  - Nothing personal is kept: query strings are dropped from addresses, and email addresses and long tokens are
 *    blanked out of messages before anything is stored or emailed. No request bodies, no cookies, no IPs.
 *  - Grouping: same source, same message (numbers blanked) and same first stack line = one row with a count.
 *  - Email: to ADMIN_EMAILS through Resend (the same service as sign-in emails); at most one per kind every
 *    6 hours and 20 a day in total, so an outage can't flood the inbox.
 *  - Browser reports are limited (300 new kinds a day) so nobody can fill the table with junk.
 *  - Recording an error never throws: a broken alert must not turn into a second error for the visitor.
 */
import { createHash } from "node:crypto";
import { q } from "./db";

export const ERRORS_SCHEMA = `
create table if not exists app_errors (
  id bigserial primary key,
  fingerprint text not null unique,
  source text not null check (source in ('server', 'browser', 'check')),
  message text not null,
  detail text not null default '',
  path text not null default '',
  count integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  alerted_at timestamptz,
  resolved_at timestamptz,
  resolved_by text
);
create index if not exists app_errors_last_idx on app_errors (last_at desc);
`;

export type ErrorSource = "server" | "browser" | "check";
export interface ErrorRow {
  id: string; source: ErrorSource; message: string; detail: string; path: string; count: number;
  first_at: string; last_at: string; alerted_at: string | null; resolved_at: string | null; resolved_by: string | null;
}

const ALERT_EVERY_HOURS = 6;
const ALERTS_PER_DAY = 20;
const NEW_BROWSER_KINDS_PER_DAY = 300;

let made: Promise<unknown> | null = null;
const ready = () => (made ??= q(ERRORS_SCHEMA).catch((e) => { made = null; throw e; }));

/** Blank out anything that could identify a person or open an account. */
export function scrub(text: string, max = 2000) {
  return String(text ?? "")
    .replace(/[^\s@"'<>()]{1,64}@[^\s@"'<>()]{1,255}\.[A-Za-z]{2,}/g, "[email]")
    .replace(/\b(?:Bearer\s+)?[A-Za-z0-9_\-+/=.]{32,}\b/g, "[token]")
    .replace(/(postgres(?:ql)?:\/\/)[^\s]+/gi, "$1[hidden]")
    .slice(0, max);
}

/** Only the path: no query string (sign-in links carry their token there) and no fragment. */
export function cleanPath(p: string) {
  const s = String(p ?? "");
  let path = s;
  try { path = new URL(s, "http://x").pathname; } catch { path = s.split(/[?#]/)[0]; }
  return scrub(path, 300);
}

export function fingerprint(source: ErrorSource, message: string, detail: string) {
  const firstFrame = detail.split("\n").map((l) => l.trim()).find((l) => l.startsWith("at ") || l.includes("@")) ?? "";
  const norm = (x: string) => x.replace(/\d+/g, "#").replace(/\?[^\s)]*/g, "");
  return createHash("sha256").update(`${source}\n${norm(message)}\n${norm(firstFrame)}`).digest("hex").slice(0, 40);
}

function adminEmails() {
  return (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean);
}

async function sendAlert(row: ErrorRow, again: boolean) {
  const key = process.env.RESEND_API_KEY;
  const to = adminEmails();
  if (!key || !to.length) return false;
  const site = (process.env.APP_URL ?? "").replace(/\/+$/, "");
  const where = process.env.VERCEL_ENV === "production" ? "inraf.com" : process.env.VERCEL_ENV ? "staging" : "local";
  const subject = `[InRaf ${where}] ${again ? "Error is back" : "New error"}: ${row.message.slice(0, 80)}`;
  const text = [
    `${again ? "An error marked fixed has happened again" : "A new kind of error"} on ${where}.`,
    "",
    `What: ${row.message}`,
    `Where: ${row.source === "browser" ? "in a visitor's browser" : row.source === "check" ? "a scheduled check" : "on the server"}${row.path ? `, ${row.path}` : ""}`,
    `Seen: ${row.count} time(s), first ${row.first_at}`,
    "",
    row.detail ? row.detail.split("\n").slice(0, 8).join("\n") : "",
    "",
    site ? `Details: ${site}/admin?tab=errors` : "Details: Admin → Errors",
    `You get at most one email per kind of error every ${ALERT_EVERY_HOURS} hours.`,
  ].join("\n");
  const from = process.env.EMAIL_FROM || "InRaf <login@inraf.com>";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, text }),
  });
  return r.ok;
}

/** Write an error down and email the team if it's new (or back). Never throws. */
export async function recordError(input: { source: ErrorSource; message: unknown; detail?: unknown; path?: unknown }): Promise<ErrorRow | null> {
  try {
    await ready();
    const message = scrub(String(input.message ?? "Unknown error"), 500) || "Unknown error";
    const detail = scrub(String(input.detail ?? ""), 4000);
    const path = input.path ? cleanPath(String(input.path)) : "";
    const fp = fingerprint(input.source, message, detail);

    if (input.source === "browser") {
      const known = await q("select 1 from app_errors where fingerprint = $1", [fp]);
      if (!known.rowCount) {
        const today = await q<{ n: string }>("select count(*) as n from app_errors where source = 'browser' and first_at > now() - interval '1 day'");
        if (Number(today.rows[0].n) >= NEW_BROWSER_KINDS_PER_DAY) return null;
      }
    }

    const r = await q<ErrorRow & { was_resolved: boolean; inserted: boolean }>(
      `insert into app_errors (fingerprint, source, message, detail, path) values ($1, $2, $3, $4, $5)
       on conflict (fingerprint) do update set count = app_errors.count + 1, last_at = now(),
         detail = excluded.detail, path = excluded.path,
         resolved_at = null, resolved_by = null
       returning id::text, source, message, detail, path, count, first_at, last_at, alerted_at, resolved_at, resolved_by,
         (xmax = 0) as inserted,
         (select resolved_at is not null from app_errors old where old.fingerprint = $1) as was_resolved`,
      [fp, input.source, message, detail, path],
    );
    const row = r.rows[0];
    const again = !row.inserted && row.was_resolved;
    const due = row.inserted || again || !row.alerted_at || Date.now() - new Date(row.alerted_at).getTime() > ALERT_EVERY_HOURS * 3600_000;
    if (due) {
      const sent = await q<{ n: string }>("select count(*) as n from app_errors where alerted_at > now() - interval '1 day'");
      if (Number(sent.rows[0].n) < ALERTS_PER_DAY) {
        // Claim the alert first, so two servers seeing the same error at once send one email.
        const claim = await q(
          `update app_errors set alerted_at = now() where id = $1 and (alerted_at is null or alerted_at < now() - interval '${ALERT_EVERY_HOURS} hours' or $2)`,
          [row.id, again],
        );
        if (claim.rowCount) await sendAlert(row, again).catch(() => false);
      }
    }
    return row;
  } catch (e) {
    console.error("[errors] could not record an error", e);
    return null;
  }
}

/** A report sent by a visitor's browser (POST /api/client-errors). Only plain strings, trimmed. */
export async function recordBrowserError(body: Record<string, unknown>) {
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
  const message = str(body.message, 500);
  if (!message) return { ok: true };
  await recordError({ source: "browser", message, detail: str(body.stack, 4000), path: str(body.path, 500) });
  return { ok: true };
}

export async function listErrors(limit = 200): Promise<ErrorRow[]> {
  await ready();
  const r = await q<ErrorRow>(
    `select id::text, source, message, detail, path, count, first_at, last_at, alerted_at, resolved_at, resolved_by
       from app_errors order by (resolved_at is null) desc, last_at desc limit $1`, [limit]);
  return r.rows;
}

export async function setResolved(id: string, by: string, resolved: boolean) {
  await ready();
  await q("update app_errors set resolved_at = case when $2 then now() else null end, resolved_by = case when $2 then $3 else null end where id = $1",
    [id, resolved, by]);
}

/** Error reports are kept for up to 6 months after they were last seen (Privacy Policy §5). Run nightly. */
export async function purgeOldErrors() {
  try {
    await ready();
    const r = await q("delete from app_errors where last_at < now() - interval '183 days'");
    return r.rowCount ?? 0;
  } catch (e) {
    console.error("[errors] purge failed", e);
    return 0;
  }
}
