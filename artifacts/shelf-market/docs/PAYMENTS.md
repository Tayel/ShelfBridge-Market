# Payments

## What InRaf charges, and how it is paid today

| Charge | Who pays | When |
|---|---|---|
| Shop plan (€19, €39 or €69) | the shop | monthly, from day 31 of its first rental; no bill for a month with no rental on its first day |
| Placement fee (10% of the monthly rent, at least €4) | the maker | monthly, while the rental runs |

Both are invoiced by the platform and paid by bank transfer. The team confirms each payment in Admin.
Rent, deposits and sales are paid directly between shop and maker. InRaf never receives or holds them.

## Card payments: built, switched off, not yet tested with Stripe

`server/stripe.ts` opens a Stripe Checkout page for InRaf's own invoices. It has been tested only against a stand-in
for Stripe. Until `STRIPE_SECRET_KEY` is set, no card button appears anywhere.

To switch it on:

1. Open a Stripe account for the legal entity that invoices in Portugal.
2. On **staging** only, set `STRIPE_SECRET_KEY` to a test key (`sk_test_…`) in Vercel. Never commit it.
3. In Stripe, add a webhook to `https://<staging address>/api/stripe/webhook` for `checkout.session.completed` and
   `checkout.session.async_payment_succeeded`. No signing secret is needed: the server never trusts the message, it
   asks Stripe for the session with its own key and checks that it is paid, in euros, for the exact amount.
4. Pay one shop plan and one placement fee with Stripe's test cards. Check both show as paid, once, in Admin.
   Also check a cancelled payment and a payment where the browser is closed before returning.
5. Only then set a live key in production, and pay one real invoice yourself first.

The invoices the platform shows are payment requests, not certified Portuguese tax invoices. Certified invoicing
software (or an accountant) has to issue those.

## Should rent go through InRaf too? Not yet

Stripe Connect could split a maker's rent between the shop and InRaf. It fits a European marketplace, but:

- every shop would have to pass Stripe's identity checks before earning anything, which slows the first sign-ups;
- each payment costs a processing fee on the full rent, on top of Connect's own fees (check the current Portugal prices);
- refunds, failed payments and disputes over rent would land on InRaf;
- taking rent changes the legal, tax and reporting position, which needs advice first.

Look at it again after the 90-day pilot, if late rent or shops and makers leaving the platform turn out to be real
problems. The groundwork is in place: agreements, amounts in cents and an invoice record per month.
