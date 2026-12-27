/**
 * The 90-day Lisbon launch scorecard. What the marketplace can count (approved shops, rentals, renewals, revenue) is
 * counted from real records only. What it can't know (interviews, satisfaction, money spent) is logged by the InRaf
 * team. The targets are internal validation goals, not industry benchmarks or promises.
 */
import type { LaunchEntry, LaunchKind, State } from "./types";
import { DemoError, ROLE_LABEL, audit } from "./ops";
import { platformRevenue } from "./billing";
import { realState } from "./samples";
import { nowIso, round2, today, uid } from "./util";
import { msg } from "../i18n/core";

export const LAUNCH_KINDS: { id: LaunchKind; label: string; /** what `value` means, if anything */ value?: "score" | "money" | "yesno" }[] = [
  { id: "shop_interview", label: msg("Shop owner interview"), value: "yesno" },
  { id: "maker_interview", label: msg("Maker interview"), value: "yesno" },
  { id: "shop_score", label: msg("Shop satisfaction (1–10)"), value: "score" },
  { id: "maker_score", label: msg("Maker satisfaction (1–10)"), value: "score" },
  { id: "marketing_cost", label: msg("Marketing and sales cost"), value: "money" },
  { id: "other_cost", label: msg("Other operating cost"), value: "money" },
];
function fail(m: string): never { throw new DemoError(m); }

export function addLaunchEntry(s: State, a: { kind: LaunchKind; date: string; value?: number; note?: string }, by: string): string {
  const k = LAUNCH_KINDS.find((x) => x.id === a.kind) ?? fail("Choose what you're recording.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date ?? "") || a.date > today()) fail("Enter the date it happened (not in the future).");
  const value = a.value === undefined || a.value === null ? undefined : Number(a.value);
  if (k.value === "score" && !(value !== undefined && Number.isInteger(value) && value >= 1 && value <= 10)) fail("Enter a score from 1 to 10.");
  if (k.value === "money" && !(value !== undefined && value > 0 && value <= 1_000_000)) fail("Enter an amount above zero.");
  if (k.value === "yesno" && value !== undefined && value !== 0 && value !== 1) fail("Say yes or no.");
  const e: LaunchEntry = { id: uid("lch"), kind: k.id, date: a.date, value: value === undefined ? undefined : round2(value), note: String(a.note ?? "").trim().slice(0, 500) || undefined, at: nowIso(), by };
  s.launch = [...(s.launch ?? []), e];
  audit(s, ROLE_LABEL.admin, "launch.logged", e.id, `${k.label}, ${a.date}`);
  return e.id;
}
export function removeLaunchEntry(s: State, id: string) {
  if (!(s.launch ?? []).some((x) => x.id === id)) fail("Entry not found.");
  s.launch = s.launch!.filter((x) => x.id !== id);
  audit(s, ROLE_LABEL.admin, "launch.removed", id, "Launch entry removed");
}

export interface LaunchMetric { id: string; phase: 1 | 2 | 3; label: string; actual: number | null; target: number | null; unit: "count" | "pct" | "score" | "money"; source: "records" | "logged" }

/** Every scorecard line for real marketplace data in Portugal. `null` means there is nothing to measure yet. */
export function launchMetrics(all: State, day = today()): LaunchMetric[] {
  const r = realState(all);
  const shops = r.shops.filter((x) => x.country === "PT"); const ids = new Set(shops.map((x) => x.id));
  const contracts = r.contracts.filter((c) => ids.has(c.shopId));
  const s: State = { ...r, shops, contracts, serviceFees: r.serviceFees.filter((f) => ids.has(f.shopId)), planInvoices: (r.planInvoices ?? []).filter((f) => ids.has(f.shopId)) };
  const log = all.launch ?? [];
  const of = (k: LaunchKind) => log.filter((e) => e.kind === k);
  const avg = (k: LaunchKind) => { const xs = of(k).map((e) => e.value ?? 0); return xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null; };
  const cost = (k: LaunchKind) => round2(of(k).reduce((a, e) => a + (e.value ?? 0), 0));
  const signed = contracts.filter((c) => c.versions.some((v) => v.status === "executed" || v.status === "superseded"));
  const ran = signed.filter((c) => c.versions.some((v) => v.status === "executed" && v.snapshot.terms.start <= day));
  // A rental has come up for renewal once its first agreed term is over, or it was renewed before that.
  const renewed = signed.filter((c) => c.versions.some((v) => v.kind === "renewal" && (v.status === "executed" || v.status === "superseded")));
  const due = signed.filter((c) => renewed.includes(c) || (!!c.terminatedAt) || (c.versions.find((v) => v.status === "executed")?.snapshot.terms.end ?? "9") <= day);
  const rev = platformRevenue(s, day);
  const pay = [...of("shop_interview"), ...of("maker_interview")].filter((e) => e.value !== undefined);
  const sold = r.orders.filter((o) => ids.has(o.shopId) && o.payment === "captured");
  const M = (id: string, phase: 1 | 2 | 3, label: string, actual: number | null, target: number | null, unit: LaunchMetric["unit"], source: LaunchMetric["source"]): LaunchMetric => ({ id, phase, label, actual, target, unit, source });
  const spent = round2(cost("marketing_cost") + cost("other_cost"));
  return [
    M("shopInterviews", 1, msg("Shop owners interviewed"), of("shop_interview").length, 10, "count", "logged"),
    M("makerInterviews", 1, msg("Makers interviewed"), of("maker_interview").length, 20, "count", "logged"),
    M("willing", 1, msg("Said they would pay this price"), pay.length ? Math.round((pay.filter((e) => e.value === 1).length / pay.length) * 100) : null, 40, "pct", "logged"),
    M("pilots", 1, msg("Pilot shops approved"), shops.filter((x) => x.status === "approved").length, 10, "count", "records"),
    M("rentals", 2, msg("Rentals started"), ran.length, 30, "count", "records"),
    M("units", 2, msg("Products sold and recorded"), sold.reduce((a, o) => a + o.qty, 0), null, "count", "records"),
    M("makerScore", 2, msg("Maker satisfaction"), avg("maker_score"), 8, "score", "logged"),
    M("shopScore", 2, msg("Shop satisfaction"), avg("shop_score"), 8, "score", "logged"),
    M("renewal", 3, msg("Makers who renewed"), due.length ? Math.round((renewed.length / due.length) * 100) : null, 50, "pct", "records"),
    M("payingShops", 3, msg("Shops past their free month"), rev.payingShops, null, "count", "records"),
    M("revenuePerShop", 3, msg("InRaf income received per active shop"), rev.activeShops ? round2(rev.received / rev.activeShops) : null, null, "money", "records"),
    M("costs", 3, msg("Operating costs logged"), spent, null, "money", "logged"),
    M("cac", 3, msg("Marketing cost per shop with a rental"), rev.activeShops ? round2(cost("marketing_cost") / rev.activeShops) : null, 80, "money", "logged"),
    M("result", 3, msg("Income received minus costs logged"), round2(rev.received - spent), null, "money", "logged"),
  ];
}
