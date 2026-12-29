/**
 * People who ask to take part before they open an account (/join). Kept in their own table, outside the shared
 * marketplace document, so only the InRaf team can read them. Deleted twelve months after the last contact, or at once
 * when someone asks.
 */
import type { IncomingMessage } from "node:http";
import { HttpError, q } from "./db";

export const LEADS_SCHEMA = `
create table if not exists launch_leads (
  id bigserial primary key, side text not null check (side in ('shop', 'maker')), name text not null, email text not null,
  business text not null default '', area text not null default '', details text not null default '', heard text not null default '',
  status text not null default 'new', note text not null default '', ip text, consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), updated_by text
);
create unique index if not exists launch_leads_email_idx on launch_leads (email, side);
create index if not exists launch_leads_ip_idx on launch_leads (ip, created_at);
`;
let made: Promise<unknown> | null = null;
const ready = () => (made ??= q(LEADS_SCHEMA).catch((e) => { made = null; throw e; }));

export const LEAD_STATUSES = ["new", "contacted", "interviewed", "joined", "not_now"] as const;
export const LEAD_SOURCES = ["visit", "friend", "social", "search", "market", "association", "other"] as const;
export const LEAD_KEEP_MONTHS = 12;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const ipOf = (req: IncomingMessage) => String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "").split(",")[0].trim().slice(0, 64);
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

export interface LeadInput { side: "shop" | "maker"; name: string; email: string; business: string; area: string; details: string; heard: string }
/** Checks a form before anything is stored. Exported for tests. */
export function cleanLead(b: Record<string, unknown>): LeadInput {
  const side = b.side === "shop" || b.side === "maker" ? b.side : null;
  if (!side) throw new HttpError(400, "Tell us if you have a shop or make products.");
  const name = text(b.name, 120), email = text(b.email, 320).toLowerCase(), business = text(b.business, 160);
  if (!name) throw new HttpError(400, "Enter your name.");
  if (!EMAIL_RE.test(email)) throw new HttpError(400, "Enter a valid email address so we can reply.");
  if (!business) throw new HttpError(400, side === "shop" ? "Enter the name of your shop." : "Tell us what you make.");
  if (b.consent !== true) throw new HttpError(400, "Please confirm that we may contact you.");
  const heard = text(b.heard, 20);
  return { side, name, email, business, area: text(b.area, 120), details: text(b.details, 1500), heard: (LEAD_SOURCES as readonly string[]).includes(heard) ? heard : "" };
}

export async function submitLead(req: IncomingMessage, body: Record<string, unknown>) {
  // Bots fill the hidden field; people never see it. Answer as usual and store nothing.
  if (text(body.website, 200)) return { ok: true as const };
  const l = cleanLead(body);
  await ready();
  const ip = ipOf(req);
  const recent = await q<{ n: string }>("select count(*) as n from launch_leads where ip = $1 and updated_at > now() - interval '1 hour'", [ip]);
  if (Number(recent.rows[0].n) >= 5) throw new HttpError(429, "Too many requests from here. Please try again later or email us.");
  // Same answer whether or not the address was already here, so the form can't be used to look people up.
  await q(`insert into launch_leads (side, name, email, business, area, details, heard, ip) values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (email, side) do update set name = excluded.name, business = excluded.business, area = excluded.area, details = excluded.details,
       heard = case when excluded.heard = '' then launch_leads.heard else excluded.heard end, ip = excluded.ip, consent_at = now(), updated_at = now()`,
  [l.side, l.name, l.email, l.business, l.area, l.details, l.heard, ip]);
  return { ok: true as const };
}

interface Row { id: string; side: string; name: string; email: string; business: string; area: string; details: string; heard: string; status: string; note: string; created_at: string; updated_at: string }
export async function listLeads() {
  await ready();
  const r = await q<Row>("select id, side, name, email, business, area, details, heard, status, note, created_at, updated_at from launch_leads order by (status = 'new') desc, created_at desc limit 1000");
  return r.rows.map((x) => ({ id: String(x.id), side: x.side, name: x.name, email: x.email, business: x.business, area: x.area, details: x.details, heard: x.heard, status: x.status, note: x.note, createdAt: x.created_at, updatedAt: x.updated_at }));
}
export async function updateLead(id: string, body: Record<string, unknown>, by: string) {
  await ready();
  if (body.remove === true) { const d = await q("delete from launch_leads where id = $1", [id]); if (!d.rowCount) throw new HttpError(404, "Not found."); return; }
  const status = String(body.status ?? "");
  if (!(LEAD_STATUSES as readonly string[]).includes(status)) throw new HttpError(400, "Invalid status.");
  const r = await q("update launch_leads set status = $2, note = coalesce($3, note), updated_by = $4, updated_at = now() where id = $1", [id, status, body.note === undefined ? null : text(body.note, 1000), by]);
  if (!r.rowCount) throw new HttpError(404, "Not found.");
}
/** For the nightly email to the team: how many wait for a first contact. */
export async function waitingLeads() {
  await ready();
  const r = (await q<{ n: string; last: string | null }>("select count(*) as n, max(id) as last from launch_leads where status = 'new'")).rows[0]!;
  return { count: Number(r.n), last: String(r.last ?? "") };
}
export async function purgeOldLeads() { await ready(); await q(`delete from launch_leads where updated_at < now() - interval '${LEAD_KEEP_MONTHS} months'`); }
