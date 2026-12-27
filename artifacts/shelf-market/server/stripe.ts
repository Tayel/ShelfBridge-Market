/**
 * Card payments for InRaf's own charges (shop plans and placement fees), through Stripe Checkout.
 *
 * Off until STRIPE_SECRET_KEY is set on the server: without it the site keeps showing bank-transfer instructions and
 * no payment button. Rent, deposits and shoppers' payments are never taken here; those need Stripe Connect, a legal
 * review and InRaf's own onboarding of shops first (docs/PAYMENTS.md).
 *
 * A payment counts only after this server has read the Checkout session back from Stripe with its own key and checked
 * that it is paid, in euros, for the exact amount. So the webhook body is treated as a hint and never trusted: a
 * forged one can only make us look up a real session. Settling twice is harmless.
 */
import type { PlanInvoice, ServiceFeeInvoice, State } from "../src/lib/types";
import * as ops from "../src/lib/ops";
import { confirmPlanPaid } from "../src/lib/billing";
import { planInvoiceStatus } from "../src/lib/plans";
import { HttpError } from "./db";
import type { Me } from "./auth";

const API = "https://api.stripe.com/v1";
const key = () => process.env.STRIPE_SECRET_KEY ?? "";
export const stripeReady = () => /^(sk|rk)_(test|live)_/.test(key());
export const stripeTestMode = () => /^(sk|rk)_test_/.test(key());

type Fetch = typeof fetch;
interface Session { id: string; url?: string; payment_status?: string; amount_total?: number; currency?: string; metadata?: Record<string, string>; livemode?: boolean }

async function stripe(path: string, form: Record<string, string> | undefined, f: Fetch, idempotency?: string): Promise<Session> {
  const r = await f(`${API}${path}`, {
    method: form ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key()}`, ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}), ...(idempotency ? { "Idempotency-Key": idempotency } : {}) },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  const body = await r.json().catch(() => ({})) as Session & { error?: { message?: string } };
  // Stripe's own message can name the account, so it goes to the log and not to the visitor.
  if (!r.ok) { console.error("stripe", r.status, body.error?.message); throw new HttpError(502, "The card payment page couldn't be opened. Try again, or pay by bank transfer."); }
  return body;
}

type Bill = { kind: "plan"; inv: PlanInvoice } | { kind: "fee"; inv: ServiceFeeInvoice };
export function findBill(s: State, id: string): Bill | null {
  const p = s.planInvoices.find((x) => x.id === id); if (p) return { kind: "plan", inv: p };
  const f = s.serviceFees.find((x) => x.id === id); return f ? { kind: "fee", inv: f } : null;
}
const statusOf = (b: Bill) => (b.kind === "plan" ? planInvoiceStatus(b.inv) : ops.feeStatus(b.inv));
export const mayPay = (s: State, b: Bill, me: Me) => (b.kind === "plan" ? s.shops.find((x) => x.id === b.inv.shopId)?.ownerUserId === me.id : b.inv.holderId === me.holderId);

/** Opens a Stripe page for one invoice and returns its address. */
export async function startCheckout(s: State, id: string, me: Me, origin: string, f: Fetch = fetch): Promise<string> {
  if (!stripeReady()) throw new HttpError(503, "Card payments aren't open yet. Pay by bank transfer.");
  const b = findBill(s, id);
  if (!b || !mayPay(s, b, me)) throw new HttpError(404, "Invoice not found.");
  const st = statusOf(b);
  if (st !== "due" && st !== "overdue") throw new HttpError(409, "This invoice doesn't need paying.");
  const cents = Math.round(b.inv.amount * 100);
  const back = `${origin}/billing/done`;
  const session = await stripe("/checkout/sessions", {
    mode: "payment", customer_email: me.email, client_reference_id: b.inv.id,
    "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "eur", "line_items[0][price_data][unit_amount]": String(cents),
    "line_items[0][price_data][product_data][name]": `${b.inv.ref} · ${b.inv.label}`.slice(0, 250),
    "metadata[invoice]": b.inv.id, "metadata[ref]": b.inv.ref,
    success_url: `${back}?session={CHECKOUT_SESSION_ID}`, cancel_url: `${origin}${b.kind === "plan" ? "/owner-dashboard" : "/dashboard"}?tab=money`,
  }, f, `inraf-${b.inv.id}-${cents}-${new Date().toISOString().slice(0, 13)}`);
  if (!session.url) throw new HttpError(502, "The card payment page couldn't be opened. Try again, or pay by bank transfer.");
  return session.url;
}

/** Reads a session back from Stripe and says which invoice it pays, or null when it isn't a finished InRaf payment. */
export async function paidSession(sessionId: string, f: Fetch = fetch): Promise<{ invoice: string; cents: number; session: string } | null> {
  if (!stripeReady() || !/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(sessionId)) return null;
  const x = await stripe(`/checkout/sessions/${sessionId}`, undefined, f);
  if (x.id !== sessionId || x.payment_status !== "paid" || x.currency !== "eur" || !x.metadata?.invoice) return null;
  return { invoice: x.metadata.invoice, cents: x.amount_total ?? 0, session: x.id };
}

/** Marks the invoice paid once. False when there is nothing to do (already paid, cancelled, or the amount differs). */
export function settle(s: State, p: { invoice: string; cents: number; session: string }): boolean {
  const b = findBill(s, p.invoice);
  if (!b) return false;
  const st = statusOf(b);
  if (st !== "due" && st !== "overdue") {
    // Paid twice, or paid after a waiver: the money is real, so the team has to see it and refund it.
    if (b.inv.reference !== p.session && !s.audit.some((a) => a.action === "stripe.unmatched" && a.detail.includes(p.session))) {
      ops.audit(s, "System", "stripe.unmatched", b.inv.ref, `Card payment ${p.session} arrived for an invoice that is ${st}. Refund it in Stripe.`);
      ops.notify(s, "admin", "Card payment to refund", `${b.inv.ref} was already ${st} when a card payment arrived. Refund it in Stripe.`, "/admin?tab=revenue");
    }
    return false;
  }
  if (Math.round(b.inv.amount * 100) !== p.cents) { ops.audit(s, "System", "stripe.mismatch", b.inv.ref, `Card payment ${p.session} was for a different amount; not recorded as paid`); return false; }
  const how = { method: "Card", reference: p.session };
  if (b.kind === "plan") confirmPlanPaid(s, b.inv.id, how, "System (Stripe)"); else ops.confirmServiceFeePaid(s, b.inv.id, how);
  return true;
}
