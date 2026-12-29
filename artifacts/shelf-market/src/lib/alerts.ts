/**
 * Email alerts: which notices are also emailed, the reminders the daily job adds, and how an email looks.
 * Every email is a notice the person already has on InRaf, so nothing reaches anyone who couldn't see it there.
 * Sending, the queue and the on/off choice are in server/alerts.ts.
 */
import { type Locale, msg, translate, translateMessage } from "../i18n/core";
import { SETTLEMENT_DAYS } from "./payments";
import { invoiceStatus } from "./selectors";
import { longDate } from "./agreement";
import { addDays, addMonths, nowIso, round2, today } from "./util";
import type { Notice, Role, State } from "./types";

/** Emailed straight away: someone has to do something, or money or a rental changed. */
const NOW = new Set([
  // requests and agreements
  "New shelf rental request", "New shelf offer", "Counter-offer received", "Formal rental offer received", "Contract approved by platform",
  "Contract version rejected", "Rental agreement confirmed", "Contract renewal drafted", "Contract amendment drafted", "Contract terminated",
  // money
  "Payment reported", "Payment confirmed", "Payment from the store", "Deposit returned", "InRaf plan invoice",
  "Payment due soon", "Payment overdue", "Payment to confirm", "InRaf invoice due soon", "InRaf invoice overdue", "Sales money due soon", "Sales money overdue",
  // products and shelves
  "Low stock", "Sold out", "Product awaiting approval", "Edited product needs approval", "Product approved", "Product rejected",
  "Delivery on its way", "Delivery cancelled", "Delivery received", "Delivery received with differences", "Shelf record to confirm", "Shelf record questioned",
  "Shelf suspended", "Shelf reinstated", "Store suspended", "Store approved",
  // requests and problems
  "New request from a maker", "Incident reported", "Store says it's done: please check", "New message on your request", "New message on a request", "The maker raised a concern",
  "Application accepted", "Application declined", "Monthly sales report to check", "Sales report disputed",
]);
/** Collected into one email a day. */
const DAILY = new Set(["Sale at the store"]);

/** For the InRaf team: only what waits for someone on the team. */
const TEAM = new Set([
  "New store awaiting approval", "Contract awaiting approval", "New business application", "Service fee payment reported", "Plan payment reported",
  "Card payment to refund", "Refund requested", "Listing reported", "Incident reported", "Request escalated to InRaf", "New sign-ups", "Personal data requests",
]);

export function emailWhen(n: Pick<Notice, "role" | "title">): "now" | "daily" | null {
  if (n.role === "admin") return TEAM.has(n.title) ? "now" : null;
  if (n.role !== "owner" && n.role !== "holder") return null;
  return NOW.has(n.title) ? "now" : DAILY.has(n.title) ? "daily" : null;
}
export const EMAILED_TITLES = [...NOW, ...DAILY, ...TEAM];

// ---------------------------------------------------------------- reminders

const SOON_DAYS = 3, LATE_DAYS = 7, CONFIRM_AFTER = 3;
const dayDiff = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);
const phase = (due: string, day: string) => { const d = dayDiff(due, day); return d >= 0 && d <= SOON_DAYS ? "soon" : d < 0 && d >= -LATE_DAYS ? "late" : null; };
const accountOf = (holderId: string) => (holderId.startsWith("h-u-") ? holderId.slice(4) : undefined);

/**
 * Adds a notice for every payment that is about to fall due or is late. Run it as often as you like: each reminder has
 * its own fixed id, so it is added once. A day the job missed is caught up, but nothing older than a week is brought up.
 */
export function addReminders(s: State, day = today()): number {
  const have = new Set(s.notifications.map((n) => n.id));
  let made = 0;
  const add = (id: string, role: Role, user: string | undefined, title: string, text: string, vars: Record<string, string>, link: string) => {
    if (!user || have.has(id)) return;
    s.notifications.push({ id, at: nowIso(), role, title, body: translate("en", text, vars), link, read: false, userIds: [`u:${user}`] });
    have.add(id); made++;
  };
  const shopOf = (id: string) => s.shops.find((x) => x.id === id);
  const nameOf = (id: string) => s.holders.find((h) => h.id === id)?.name ?? "";
  const money = (n: number) => n.toFixed(2);

  for (const inv of s.invoices) {
    const st = invoiceStatus(inv);
    if (st === "paid" || st === "void" || inv.total <= 0) continue;
    const c = s.contracts.find((x) => x.id === inv.contractId), shop = c && shopOf(c.shopId);
    if (!c || !shop || shop.seeded) continue;
    const maker = accountOf(c.holderId), owner = shop.ownerUserId, link = `/contracts/${c.id}`;
    const vars = { ref: inv.ref, label: inv.label, shop: shop.name, name: nameOf(c.holderId), amount: money(inv.total), date: longDate(inv.dueDate) };
    if (inv.reported) {
      const waited = dayDiff(day, inv.reported.at.slice(0, 10));
      if (waited >= CONFIRM_AFTER && waited <= CONFIRM_AFTER + LATE_DAYS) add(`rem-confirm-${inv.id}`, "owner", owner, msg("Payment to confirm"), msg("{name} says {ref} ({label}, €{amount}) was paid on {date}. Confirm it if it has arrived, or tell them if it hasn't."), { ...vars, date: longDate(inv.reported.paidOn) }, link);
      continue;
    }
    const p = phase(inv.dueDate, day);
    if (p === "soon") add(`rem-soon-${inv.id}`, "holder", maker, msg("Payment due soon"), msg("{ref} ({label}) for {shop}: €{amount} is due on {date}. Pay the shop directly, then mark it as paid on InRaf."), vars, link);
    if (p === "late") {
      add(`rem-late-${inv.id}`, "holder", maker, msg("Payment overdue"), msg("{ref} ({label}) for {shop}: €{amount} was due on {date}. If you have paid, mark it as paid on InRaf. A late fee may apply."), vars, link);
      add(`rem-late-owner-${inv.id}`, "owner", owner, msg("Payment overdue"), msg("{name} hasn't marked {ref} ({label}) as paid: €{amount} was due on {date}. If you have received it, confirm it on InRaf."), vars, link);
    }
  }

  // InRaf's own invoices: the placement fee to the maker, the plan to the shop.
  const own = (f: { id: string; ref: string; label: string; amount: number; dueDate: string; paidAt?: string; waived?: unknown; voidedAt?: string; reported?: unknown }, role: Role, user: string | undefined, link: string) => {
    if (f.paidAt || f.waived || f.voidedAt || f.reported || f.amount <= 0) return;
    const p = phase(f.dueDate, day), vars = { ref: f.ref, label: f.label, amount: money(f.amount), date: longDate(f.dueDate) };
    if (p === "soon") add(`rem-soon-${f.id}`, role, user, msg("InRaf invoice due soon"), msg("InRaf's invoice {ref} ({label}): €{amount} is due on {date}."), vars, link);
    if (p === "late") add(`rem-late-${f.id}`, role, user, msg("InRaf invoice overdue"), msg("InRaf's invoice {ref} ({label}): €{amount} was due on {date}. If you have paid, mark it as paid on InRaf."), vars, link);
  };
  for (const f of s.serviceFees) own(f, "holder", accountOf(f.holderId), `/contracts/${f.contractId}`);
  for (const f of s.planInvoices) { const shop = shopOf(f.shopId); if (shop && !shop.seeded) own(f, "owner", shop.ownerUserId, "/owner-dashboard?tab=money"); }

  // Till sales the shop still has to pay out: each month's money is due within SETTLEMENT_DAYS of the month's end.
  const owed = new Map<string, { tokenId: string; month: string; shopId: string; holderId: string; sum: number }>();
  for (const o of s.orders) {
    if (o.channel !== "till" || o.payment !== "captured" || o.payout !== "pending") continue;
    const month = (o.capturedAt ?? o.createdAt).slice(0, 7), key = `${o.tokenId}-${month}`;
    const x = owed.get(key) ?? { tokenId: o.tokenId, month, shopId: o.shopId, holderId: o.holderId, sum: 0 };
    x.sum = round2(x.sum + o.net); owed.set(key, x);
  }
  for (const [key, x] of owed) {
    const shop = shopOf(x.shopId), due = addDays(addMonths(`${x.month}-01`, 1), SETTLEMENT_DAYS - 1), p = phase(due, day);
    if (!p || !shop || shop.seeded || x.sum <= 0) continue;
    const vars = { amount: money(x.sum), shop: shop.name, name: nameOf(x.holderId), date: longDate(due) };
    if (p === "soon") add(`rem-soon-sales-${key}`, "owner", shop.ownerUserId, msg("Sales money due soon"), msg("€{amount} from last month's sales at {shop} is due to {name} by {date}. Pay them, then record it on InRaf."), vars, "/owner-dashboard?tab=money");
    else {
      add(`rem-late-sales-${key}`, "owner", shop.ownerUserId, msg("Sales money overdue"), msg("€{amount} from last month's sales at {shop} was due to {name} by {date}. If you have paid, record it on InRaf."), vars, "/owner-dashboard?tab=money");
      add(`rem-late-sales-maker-${key}`, "holder", accountOf(x.holderId), msg("Sales money overdue"), msg("{shop} hasn't recorded paying you €{amount} from last month's sales. It was due by {date}. If it has arrived, ask them to record it."), vars, "/dashboard?tab=sales");
    }
  }
  return made;
}

/** What waits outside the marketplace record: sign-ups and data requests. `last` is the newest one's id, so each new arrival is told once. */
export interface Waiting { count: number; last: string }
export function addTeamReminders(s: State, w: { leads: Waiting; requests: Waiting }): number {
  let made = 0;
  const add = (id: string, title: string, text: string, x: Waiting, link: string) => {
    if (!x.count || s.notifications.some((n) => n.id === id)) return;
    s.notifications.push({ id, at: nowIso(), role: "admin", title, body: translate("en", text, { count: x.count }), link, read: false }); made++;
  };
  add(`rem-leads-${w.leads.last}`, msg("New sign-ups"), msg("People who signed up and haven't been contacted yet: {count}."), w.leads, "/admin?tab=leads");
  add(`rem-requests-${w.requests.last}`, msg("Personal data requests"), msg("Requests about personal data still open: {count}. The law sets a deadline for answering them."), w.requests, "/admin?tab=data-requests");
  return made;
}

// ---------------------------------------------------------------- the email itself

const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const short = (x: string, n: number) => (x.length > n ? `${x.slice(0, n - 1)}…` : x);
const HTML_LANG: Record<Locale, string> = { en: "en", ar: "ar-EG", tr: "tr", pt: "pt-PT" };

/** One email for one or more notices. The language's dictionary must be loaded. Names people typed are escaped. */
export function alertEmail(l: Locale, items: Pick<Notice, "title" | "body" | "link" | "role">[], site: string, stopUrl: string) {
  const T = (k: string, v?: Record<string, number>, many?: string) => translate(l, k, v, many);
  const rows = items.map((n) => ({
    title: translateMessage(l, n.title), body: short(translateMessage(l, n.body), 500),
    // Only pages of our own site, whatever a notice carries.
    url: `${site}${n.link && /^\/(?!\/)/.test(n.link) ? n.link : "/notifications"}`,
  }));
  const subject = (rows.length === 1 ? `InRaf: ${rows[0]!.title}` : T(msg("{count} update from InRaf"), { count: rows.length }, "{count} updates from InRaf")).replace(/[\r\n]+/g, " ");
  const open = T(msg("Open on InRaf")), why = items.every((n) => n.role === "admin") ? T(msg("You get this email because you are on the InRaf team.")) : T(msg("You get this email because you have a shop or a shelf on InRaf.")), stop = T(msg("Stop these emails"));
  const text = `${rows.map((r) => `${r.title}\n${r.body}\n${r.url}`).join("\n\n")}\n\n--\n${why}\n${stop}: ${stopUrl}`;
  const html = `<div lang="${HTML_LANG[l]}" dir="${l === "ar" ? "rtl" : "ltr"}" style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1f1a17;max-width:560px">
${rows.map((r) => `<div style="margin:0 0 28px"><p style="margin:0 0 4px;font-weight:700;font-size:18px">${esc(r.title)}</p><p style="margin:0 0 12px">${esc(r.body)}</p><a href="${esc(r.url)}" style="display:inline-block;background:#d0532f;color:#fff;padding:10px 20px;border-radius:999px;text-decoration:none;font-weight:600">${esc(open)}</a></div>`).join("\n")}
<p style="color:#6b625c;font-size:13px;border-top:1px solid #e7dfd8;padding-top:12px">${esc(why)} <a href="${esc(stopUrl)}" style="color:#6b625c">${esc(stop)}</a></p></div>`;
  return { subject, text, html };
}
