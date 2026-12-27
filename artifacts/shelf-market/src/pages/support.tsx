import { Link } from "wouter";
import { Shell, PageTitle } from "@/components/shell";
import { Card } from "@/components/kit";
import { LIVE } from "@/lib/store";
import { COMPANY } from "@/lib/legal";
import { msg, t, tj } from "@/i18n";

const DEMO_FAQ: [string, string][] = [
  [msg("Who sells me the product?"), msg("The token holder renting that shelf. The store provides the space; pricing, stock and product quality are the holder's responsibility.")],
  [msg("What does the total include?"), msg("Item price, an illustrative tax amount and a disclosed platform service fee. All amounts are demo euros.")],
  [msg("When am I charged?"), msg("In this demo: authorization only holds the amount and reserves stock. Capture completes the (simulated) payment and deducts stock.")],
  [msg("How do refunds work?"), msg("Open your receipt and request a refund. A platform admin reviews it. Approved refunds are full and happen once; usable returned goods may be restocked.")],
  [msg("Is my data shared?"), msg("Everything stays in this browser. There's no account, no server and no card data.")],
];

const LIVE_FAQ: [string, string][] = [
  [msg("Who sells me the product?"), msg("The token holder renting that shelf. The store provides the space; pricing, stock and product quality are the holder's responsibility.")],
  [msg("What does the total include?"), msg("The price the store charges at its till for the maker's product. InRaf adds no fee for shoppers.")],
  [msg("How do I pay?"), msg("At the store's till, as you would for anything else in the shop. Scan the shelf's QR code to see the products, prices and the maker behind them.")],
  [msg("How do refunds work?"), msg("Ask the store where you bought it. The store gives the refund and records it on InRaf, so the maker is told.")],
  [msg("Is my data shared?"), msg("Store owners and makers sign in with their email. We show your name to the people you deal with; contracts, orders and earnings are only visible to the parties involved and the InRaf team. Shoppers don't need an account, and we never ask for card details.")],
];

const FAQ = LIVE ? LIVE_FAQ : DEMO_FAQ;

export default function Support() {
  return (
    <Shell title={t("Help & refunds")} back="/orders">
      <PageTitle title={t("Help & refunds")} sub={LIVE ? t("Questions about an order, a refund or your shelf.") : t("Customer support information for the demo.")} />
      <div className="mx-auto mt-8 max-w-2xl space-y-3">
        {FAQ.map(([q, a]) => <Card key={q}><p className="font-medium">{t(q)}</p><p className="mt-1 text-sm text-muted-foreground">{t(a)}</p></Card>)}
        <Card>
          <p className="font-medium">{t("Contact")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{LIVE ? tj("Email us at {email}.", { email: <a href={`mailto:${COMPANY.email}`} className="text-primary underline" data-testid="link-support-email">{COMPANY.email}</a> }) : t("Support messaging, email and phone are not connected in this demo.")} {tj("Use refund requests on your {receipts}.", { receipts: <Link href="/orders" className="text-primary underline" data-testid="link-orders">{t("receipts")}</Link> })}</p>
        </Card>
      </div>
    </Shell>
  );
}
