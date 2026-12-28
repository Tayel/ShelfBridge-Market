import { Link } from "wouter";
import { Shell, PageTitle } from "@/components/shell";
import { Card, SmallButton } from "@/components/kit";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import { LIVE, useStore } from "@/lib/store";
import { PRIORITY_COUNTRIES } from "@/lib/data";
import { intlTag, t, tj, tm, msg } from "@/i18n";

const STEPS: [string, string, string][] = [
  [msg("Store owner"), msg("List a shop, add registration (demo value), shelf size, capacity and rental terms. The admin approves the store."), "/owner"],
  [msg("Token holder"), msg("Pick a shelf and request a contract. A versioned snapshot is frozen."), "/explore"],
  [msg("Platform admin"), msg("Approve the contract version."), "/admin?tab=contracts"],
  [msg("Both parties"), msg("Each reviews and types a name. Sample stores/holders use “simulate signature”. Activation needs all three."), "/dashboard?tab=contracts"],
  [msg("Token holder"), msg("Add products (SKU, batch, expiry, tax, quantity). Owner approves; holder puts them on sale."), "/dashboard"],
  [msg("Customer"), msg("Open the shelf catalog (or its QR), pick a quantity, review totals, simulate authorization, then capture."), "/scan"],
  [msg("Admin"), msg("Initiate payouts and confirm or fail them as the simulated provider. Review refunds, reconcile, export CSV."), "/admin?tab=finance"],
];

export default function Guide() {
  if (LIVE) return <LiveGuide />;
  return <DemoGuide />;
}

const LIVE_STEPS: [string, string, string, string][] = [
  [msg("Store owner"), msg("Sign in with your email, list your shop with photos of the front and the shelf, your business registration, shelf size and rental terms."), "/start?as=owner", msg("List your shop")],
  [msg("InRaf team"), msg("We review every new store before it's shown on InRaf. You'll see the decision in your notifications."), "/notifications", msg("Notifications")],
  [msg("Maker"), msg("Sign in, find a shelf near your customers and request it. The request becomes a contract with a fixed version of the terms."), "/start?as=holder", msg("Find a shelf")],
  [msg("Both sides"), msg("InRaf approves the contract, then the store owner and the maker each sign it. The shelf is yours once all three are done."), "/dashboard?tab=contracts", msg("Your contracts")],
  [msg("Maker"), msg("Add your products with batch, expiry, tax and quantity. The store owner approves them, then you put them on sale."), "/dashboard", msg("Holder portal")],
  [msg("Shopper"), msg("Scan the QR on the shelf or browse online, pick a quantity and check out. No account needed."), "/scan", msg("Scan a shelf")],
];

function LiveGuide() {
  return (
    <Shell title={t("How InRaf works")} back="/">
      <PageTitle title={t("How InRaf works")} sub={t("Neighbourhood shops rent out empty shelves; small makers stock them and sell. Open in {countries}.", { countries: PRIORITY_COUNTRIES.map((c) => t(c.name)).join(", ") })} />
      <div className="mx-auto mt-8 max-w-3xl space-y-6">
        <Card>
          <p className="font-display text-xl font-bold">{t("From empty shelf to first sale")}</p>
          <ol className="mt-3 space-y-3 text-sm">
            {LIVE_STEPS.map(([who, what, href, cta], i) => (
              <li key={i} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span><span><b>{t(who)}.</b> {t(what)} <Link href={href} className="text-primary underline">{t(cta)}</Link></span></li>
            ))}
          </ol>
        </Card>
        <Card>
          <p className="font-display text-xl font-bold">{t("Accounts and privacy")}</p>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
            <li>{t("No passwords. You sign in with a one-time link sent to your email.")}</li>
            <li>{t("Your name is shown to the store owners and makers you deal with. Business registration numbers are seen by the InRaf team and by the shop or maker you deal with.")}</li>
            <li>{t("Contracts, invoices, orders and earnings are only visible to the people involved and the InRaf team.")}</li>
          </ul>
        </Card>
        <Card className="border-amber-500/30">
          <p className="font-display text-xl font-bold">{t("Good to know")}</p>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
            <li><b>{t("Money is paid directly.")}</b> {t("Makers pay rent and deposits to the store owner, who confirms receipt on InRaf. Shoppers pay at the store's till; the store records each sale and pays the maker monthly. InRaf records every step but never holds rent or sales money, and takes no commission on sales.")}</li>
            <li><b>{t("What InRaf charges.")}</b> {t("Listing and applying are free. Once a shelf is rented, the shop pays a flat monthly plan after its first 30 days, and the maker pays a placement fee shown in the offer before accepting. See Pricing for the amounts.")}</li>
            <li><b>{t("Signatures.")}</b> {t("The store owner issues a formal offer and the maker accepts it by typing their name; InRaf records the time and a fingerprint of the text. In some countries a certified electronic or paper signature may also be needed.")}</li>
            <li><b>{t("Tax.")}</b> {t("Tax rates shown are a guide; each side is responsible for its own taxes.")}</li>
            <li>{tj("{tokens} are a record of the right to use a shelf, not crypto or an investment.", { tokens: <b>{t("Tokens")}</b> })}</li>
          </ul>
        </Card>
        <p className="text-center text-sm text-muted-foreground">{tj("Questions? {link}", { link: <Link href="/support" className="text-primary underline">{t("Help & refunds")}</Link> })}</p>
      </div>
    </Shell>
  );
}

function DemoGuide() {
  const st = useStore();
  const { act, error } = useAct();
  return (
    <Shell title={t("Demo guide")} back="/">
      <PageTitle title={t("How this demo works")} sub={t("Shelf rental, contracts, QR sales and settlement, simulated end-to-end. Priority markets: {countries}.", { countries: PRIORITY_COUNTRIES.map((c) => t(c.name)).join(", ") })} />
      <div className="mx-auto mt-8 max-w-3xl space-y-6">
        <Card>
          <p className="font-display text-xl font-bold">{t("Try it in seven steps")}</p>
          <ol className="mt-3 space-y-2 text-sm">
            {STEPS.map(([who, what, href], i) => (
              <li key={i} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span><span><b>{t(who)}.</b> {t(what)} <Link href={href} className="text-primary underline" data-testid={`link-step-${i + 1}`}>{t("Go")}</Link></span></li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">{t("Use “View as” in the header to switch views. It's a demo selector, not a login or a permission check — every page stays reachable.")}</p>
        </Card>
        <Card>
          <p className="font-display text-xl font-bold">{t("What's included")}</p>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
            <li>{t("Stores with registration (demo value), shelf dimensions, capacity, floor-plan location and rental terms; admin approve/suspend.")}</li>
            <li>{t("Contract requests with immutable versioned snapshots, platform approval, two separately recorded demo signatures, renewals/amendments as new unsigned versions, termination that releases the shelf, audit trail, and a downloadable PDF marked “DEMO — NOT A LEGAL CONTRACT”.")}</li>
            <li>{t("Rent obligations (paid/due/overdue, illustrative late fees, demo receipts) kept separate from sales.")}</li>
            <li>{t("Products with SKU, batch, expiry, tax, cost and quantity; capacity enforced; owner approval; low-stock and expiry alerts.")}</li>
            <li>{tj("Real, scannable shelf QR codes linked to {path}; authorize → capture (or decline/cancel); only capture deducts stock, once.", { path: <code>/catalog/&lt;shelf&gt;</code> })}</li>
            <li>{t("Append-only ledger, payout states (pending → processing → settled/failed) that only settle on a simulated provider confirmation, full refunds with optional restock, reconciliation and CSV export.")}</li>
            <li>{t("In-app notifications for key events, per role, read/unread.")}</li>
            <li>{t("Marketplace search: where / start / length / product, quick filters and a full filter panel, a schematic map with price pins, saved shelves, ratings with six sub-scores, Instant book, owner response stats, cancellation policies and listing reports.")}</li>
            <li>{t("Photos: a gallery on every shelf page and a cover photo on search cards. New listings must include a photo of the shelf and of the shop front; photos are resized in the browser and can be retaken in shop settings. Sample stores use real stock photos of similar shops, labelled as such.")}</li>
            <li>{t("A host page with an earnings estimate, and a three-phase listing wizard with shelf type, foot traffic, pricing model (rent, share of sales or both) and a saved draft.")}</li>
          </ul>
        </Card>
        <Card className="border-destructive/30">
          <p className="font-display text-xl font-bold">{t("Limits — please read")}</p>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
            <li><b>{t("Not legal.")}</b> {t("Typed names are not electronic signatures; generated PDFs have no legal effect. Contract wording is a template.")}</li>
            <li><b>{t("No money moves.")}</b> {t("No payment provider, card fields, bank accounts or payouts. “SIMULATED-” references are not provider IDs.")}</li>
            <li><b>{t("Illustrative tax & fees.")}</b> {t("Demo euros; percentages are examples, not tax or legal advice for any jurisdiction.")}</li>
            <li>{tj("{tokens} are contractual shelf-use demo records, not crypto or investment assets.", { tokens: <b>{t("Tokens")}</b> })}</li>
            <li><b>{t("No security.")}</b> {t("No real authentication, roles or access control. Don't enter real personal, identity or bank data.")}</li>
            <li><b>{t("One browser only.")}</b> {t("Data is saved in this browser's localStorage. Other devices (e.g. a phone scanning a QR) see their own copy — there is no server and no multi-device sync. Open tabs refresh each other, and each action re-checks the latest saved state, but this is not production-safe concurrency.")}</li>
            <li><b>{t("No messaging.")}</b> {t("Notifications are in-app only; no email or SMS.")}</li>
            <li><b>{t("Sample trust data.")}</b> {t("Reviews, ratings, response rates and foot traffic on sample stores are made up. Share-of-sales terms are frozen into each contract when it is requested; the store's cut is taken from each sale, settled with the maker's payout and reversed on refunds.")}</li>
          </ul>
        </Card>
        <Card testId="card-compliance">
          <p className="font-display text-xl font-bold">{t("Before real money moves")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("A live version with a token, stablecoin settlement and a payout on every sale would need, at least:")}</p>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
            <li><b>{t("Token rules.")}</b> {t("In the UAE, a review of whether the shelf token or any payment token falls under VARA rules, and the matching rules in each other market.")}</li>
            <li><b>{t("KYB on both sides.")}</b> {t("Business checks on every shop and every maker before a contract can start, not just a registration number.")}</li>
            <li><b>{t("Payout screening.")}</b> {t("Sanctions and watchlist screening of everyone who receives a payout, plus monitoring of sales and refunds for unusual patterns.")}</li>
            <li><b>{t("Escrow and deposits.")}</b> {t("Deposits held by a licensed provider, not by the platform's own wallet.")}</li>
          </ul>
        </Card>
        <Card>
          <p className="font-display text-lg font-bold">{t("Your data")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{st.migratedFromV1 ? t("Earlier demo data was migrated on {date}: your shops and rentals were kept; old rentals now await admin approval and both signatures (none were fabricated). The original saved copy is untouched.", { date: new Date(st.migratedFromV1).toLocaleDateString(intlTag()) }) : t("Saved in this browser.")}</p>
          <div className="mt-3"><SmallButton tone="danger" onClick={() => { if (window.confirm(t("Reset all demo data in this browser to the starting samples? Your current shops, contracts and orders here will be replaced."))) act(() => actions.reset(), t("Demo data reset")); }} testId="button-reset">{t("Reset demo data")}</SmallButton></div>
          {error && <p className="mt-2 text-sm text-destructive">{tm(error)}</p>}
        </Card>
      </div>
    </Shell>
  );
}
