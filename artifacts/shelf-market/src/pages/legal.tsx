import { Fragment, type ReactNode } from "react";
import { Link } from "wouter";
import { Mail, MapPin, ShieldCheck, Store, Users } from "lucide-react";
import { Shell, PageTitle } from "@/components/shell";
import { Card, Notice } from "@/components/kit";
import { COMPANY, TERMS_UPDATED } from "@/lib/legal";
import { intlTag, msg, t, useLocale } from "@/i18n";
import { pricingOf } from "@/lib/pricing";
import { usd, useStore } from "@/lib/store";

/** "Qistas Chain, registered in …, address" in the current language (company details themselves are data). */
const operatorLine = () =>
  `${COMPANY.operator}${COMPANY.registeredIn ? t(", registered in {place}", { place: COMPANY.registeredIn }) : ""}${COMPANY.address ? `, ${COMPANY.address}` : ""}`;
const Mailto = () => <a href={`mailto:${COMPANY.email}`} className="text-primary underline">{COMPANY.email}</a>;
/** The date the terms were last updated, written the way the current language writes dates. */
const updatedOn = () => {
  const d = new Date(TERMS_UPDATED);
  return Number.isNaN(d.getTime()) ? TERMS_UPDATED : d.toLocaleDateString(intlTag(), { day: "numeric", month: "long", year: "numeric" });
};

/**
 * A translated legal sentence or paragraph: **bold** spans become <b>, and {name} slots are filled from `parts`
 * (links, the email address). Pass it the translated paragraph so the whole paragraph is one translation.
 */
function rich(text: string, parts: Record<string, ReactNode> = {}): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|\{\w+\})/).map((piece, i) => {
    if (piece.length > 4 && piece.startsWith("**") && piece.endsWith("**")) return <b key={i}>{piece.slice(2, -2)}</b>;
    const m = /^\{(\w+)\}$/.exec(piece);
    return <Fragment key={i}>{m && m[1] in parts ? parts[m[1]] : piece}</Fragment>;
  });
}
const email = { email: <Mailto /> };

/**
 * Shown at the top of translated legal pages: the translation is for convenience, not yet reviewed by a lawyer,
 * and the English text governs. Nothing is shown in English.
 */
export function TranslationNotice() {
  const locale = useLocale();
  if (locale === "en") return null;
  return (
    <Notice testId="legal-translation-notice">
      <p className="font-semibold">{t("This is a translation for convenience. It has not yet been reviewed by a lawyer. The English version is the legally binding one; if they differ, the English version applies.")}</p>
      <p className="mt-1"><a href="?lang=en" className="underline" data-testid="link-legal-english">{t("Read the English version")}</a></p>
    </Notice>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="space-y-2" id={`s${n}`}>
      <h2 className="font-display text-xl font-bold">{n}. {title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-muted-foreground [&_b]:text-foreground [&_li]:ms-5 [&_li]:list-disc">{children}</div>
    </section>
  );
}

function LegalPage({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <Shell title={title} back="/">
      <PageTitle title={title} sub={sub} />
      <div className="mx-auto mt-6 max-w-3xl empty:hidden"><TranslationNotice /></div>
      <Card className="mx-auto mt-6 max-w-3xl space-y-7 p-6 md:p-10">
        <p className="text-xs text-muted-foreground">{rich(t("Last updated {date} · Operated by {operator} · Questions: {email}", { date: updatedOn(), operator: operatorLine() }), email)}</p>
        {children}
      </Card>
    </Shell>
  );
}

export function Terms() {
  const operator = operatorLine();
  const privacyLink = <Link href="/privacy" className="text-primary underline">{t("Privacy Policy")}</Link>;
  return (
    <LegalPage title={t("Terms of use")} sub={t("The rules for store owners, makers and shoppers on InRaf.")}>
      <Section n={1} title={t("Who we are")}>
        <p>{rich(t("InRaf (inraf.com) is operated by {operator} (“InRaf”, “we”). Contact us at {email}.", { operator }), email)}</p>
      </Section>
      <Section n={2} title={t("What InRaf is")}>
        <p>{rich(t("InRaf is a marketplace that connects **store owners** who rent out shelf space with **makers** (token holders) who stock those shelves, and with the **shoppers** who buy from them."))}</p>
        <p>{t("InRaf is not the seller of the products on a shelf: each product is sold by the maker who rents that shelf. The rental contract is between the store owner and the maker; InRaf provides the platform, the contract template and approvals.")}</p>
        <p>{rich(t("A **shelf token** is a record of a maker’s right to use a shelf under a contract. It is **not money, not crypto and not an investment**, and it gives no share in InRaf or in anyone else’s profits."))}</p>
      </Section>
      <Section n={3} title={t("How payments work")}>
        <p>{rich(t("**InRaf does not take, hold or transfer money.** Makers pay rent and deposits directly to the store owner (by bank transfer or another method they agree) and tell the store on InRaf; the store owner confirms receipt and InRaf issues a receipt. Shoppers pay for products at the store’s till, the store records each sale on InRaf, and the store pays each maker its part every month, within the period set in the contract, and records that payment."))}</p>
        <p>{rich(t("**What InRaf charges.** Store owners list and rent out shelves **free**: InRaf charges them nothing. Shoppers pay InRaf nothing, and InRaf takes no commission on sales. When a maker’s rental takes effect, the maker pays InRaf a **monthly service fee**: a percentage of the monthly rent, with a minimum amount, as stated in the offer before the maker accepts it. **A maker’s first rental on InRaf has no service fee.** Renewals and later rentals carry the fee."))}</p>
        <p>{t("The service fee is invoiced by InRaf separately from the rent and paid to InRaf, never to the store. It is not part of the rental agreement between the store owner and the maker and does not change what they owe each other. InRaf may change its fee for future rentals; a change never applies to an offer that has already been made. If InRaf introduces online payments, it will tell you in advance and ask you to agree to the updated terms.")}</p>
        <p>{t("Each side is responsible for the payments it owes and for keeping its own payment records and receipts. InRaf’s records show what each side has reported and confirmed; they are not a bank statement.")}</p>
      </Section>
      <Section n={4} title={t("Your account")}>
        <ul>
          <li>{t("You must be at least 18 and, if you act for a business, allowed to act for it.")}</li>
          <li>{t("Give accurate information and keep it up to date. You sign in with a one-time email link; keep your email account secure.")}</li>
          <li>{t("We may ask for documents to confirm who you are or your business, and we screen accounts against sanctions lists before contracts start.")}</li>
        </ul>
      </Section>
      <Section n={5} title={t("Store owners")}>
        <ul>
          <li>{t("You confirm your shop is properly licensed and that you are allowed to let shelf space to others, including any permission your landlord, mall or airport operator requires.")}</li>
          <li>{t("Your listing (photos, size, location, foot traffic, rent) must be accurate. Every new store is reviewed by InRaf before it is shown, and we need your business registration number to approve it.")}</li>
          <li>{t("You keep each rented shelf installed, safe, clean and accessible during opening hours, and you approve each product before it goes on sale.")}</li>
          <li>{t("You may refuse products that break the law, your own rules or the contract.")}</li>
          <li>{t("If you offer your own products or surplus stock, you confirm they are legal to sell, safe, correctly labelled and stored as their label requires. Expired products are never accepted; products with a date need at least 7 days of shelf life left, and food and beauty products need their expiry or best-before date. Applications are reviewed by InRaf before anything is offered for sale.")}</li>
          <li>{t("Earnings shown while you apply are estimates from your own prices, not a promise.")}</li>
          <li>{t("If you place your shop on the map, the pin must show where the shop really is.")}</li>
          <li>{rich(t("**Monthly sales reports** you send a maker must be accurate and complete, including sales you did not record on InRaf. A report is your statement to the maker: InRaf does not audit it. The maker may confirm or dispute it, and you correct a disputed report in good faith. A confirmed report does not replace the payment terms of your contract."))}</li>
        </ul>
      </Section>
      <Section n={6} title={t("Makers")}>
        <ul>
          <li>{t("You are responsible for your products: that they are legal where they are sold, safe, correctly labelled (including ingredients, origin and expiry dates) and that you hold any licence they need.")}</li>
          <li>{t("You remove expired, recalled or rejected goods within 48 hours, and collect unsold stock when a contract ends.")}</li>
          <li>{t("You are responsible for the taxes on your own sales.")}</li>
          <li>{rich(t("If you publish a **brand profile**, it must be true and yours: your own brand, a logo and photos you have the right to use, and no misleading claims (for example “organic”, “handmade” or health benefits you can’t support). InRaf may hide a profile that breaks these rules. Shops that InRaf suggests for your products are a match by category and place, not a promise of sales."))}</li>
        </ul>
      </Section>
      <Section n={7} title={t("Shelf rental contracts")}>
        <p>{t("Each rental is a contract between the store owner and the maker, built from InRaf’s template and frozen as a version both sides approve. By default it includes:")}</p>
        <ul>
          <li>{t("A security deposit of one month’s rent, unless the store owner sets another amount.")}</li>
          <li>{rich(t("**Notice to end early:** either side gives the notice set in the contract (30 days by default). A maker who ends a running contract early pays the rent for the notice period."))}</li>
          <li>{t("Late payment fees and a grace period as shown in the contract.")}</li>
          <li>{rich(t("**Governing law:** the law of the country where the store is located, with disputes first raised through InRaf, then mediation, then the courts of the store’s city."))}</li>
        </ul>
        <p>{rich(t("**Two models.** In a **shelf rental** (model A) the maker pays rent for the space and manages their own products. In **consignment** (model B) there is no rent: the store sells the maker’s products and keeps the agreed commission on each sale, and the maker owns the stock until it sells. Each model has its own terms in the contract."))}</p>
        <p>{rich(t("**Offers.** Before anyone signs, the maker and the store owner may propose different rent, commission or length. Each new offer replaces the unsigned draft; only the version both sides sign counts."))}</p>
        <p>{rich(t("**Tokens and shelves.** Holding an InRaf token or account does not by itself give you ownership of, or a right to, any physical shelf. Your rights to a shelf come only from the contract you sign and these Terms."))}</p>
        <p>{t("Typed names record each side’s agreement on InRaf. In some countries a certified electronic signature or a signed paper copy may be needed for the contract to be enforceable; you can download the contract as a PDF.")}</p>
      </Section>
      <Section n={8} title={t("Not allowed")}>
        <ul>
          <li>{t("Illegal, counterfeit, stolen, dangerous or age-restricted goods (such as tobacco, alcohol where restricted, weapons, medicines without the required licence).")}</li>
          <li>{t("False listings, fake reviews, or using InRaf to avoid a contract, fee or law.")}</li>
          <li>{t("Anything that breaks sanctions, anti-money-laundering or consumer protection rules.")}</li>
        </ul>
        <p>{t("We may remove content, suspend a store, product or account, or end a contract on the platform when these rules are broken.")}</p>
      </Section>
      <Section n={9} title={t("Messages between makers and shops")}>
        <ul>
          <li>{t("Use messages to discuss shelves, products and rentals on InRaf. Be honest and respectful: no harassment, spam or advertising for other services.")}</li>
          <li>{t("Don’t use messages to arrange payments, signatures or rentals outside InRaf to avoid a contract, a fee or a law, and don’t send or ask for bank details, passwords or identity documents.")}</li>
          <li>{rich(t("Report a message that breaks these rules. The InRaf team may read a reported conversation, remove messages, and limit or suspend messaging or an account (see the {privacy})."), { privacy: privacyLink })}</li>
          <li>{t("To prevent abuse, there are limits on how many messages and new conversations an account can send.")}</li>
        </ul>
      </Section>
      <Section n={10} title={t("Photos and content")}>
        <p>{t("You keep the rights to the photos and text you upload, including your brand profile, and allow InRaf to show them on inraf.com to run and promote the marketplace while your listing or profile is published. Messages are only used to deliver them and as described in the Privacy Policy.")}</p>
      </Section>
      <Section n={11} title={t("Liability")}>
        <p>{t("InRaf provides the platform with reasonable care but is not a party to sales between makers and shoppers, and is not responsible for a product’s quality or safety, or for a store owner’s or maker’s own obligations. Nothing in these terms limits rights you have under consumer protection law that cannot be limited.")}</p>
      </Section>
      <Section n={12} title={t("Changes and contact")}>
        <p>{rich(t("We may update these terms; we will show the new date here and ask you to agree again at your next sign-in when the change matters. Questions or complaints: {email}."), email)}</p>
      </Section>
    </LegalPage>
  );
}

export function Privacy() {
  const operator = operatorLine();
  return (
    <LegalPage title={t("Privacy policy")} sub={t("What we collect, why, who sees it and your rights.")}>
      <Section n={1} title={t("Who is responsible")}>
        <p>{rich(t("{operator} operates InRaf and is responsible for your personal data on inraf.com. Contact: {email}.", { operator }), email)}</p>
      </Section>
      <Section n={2} title={t("What we collect")}>
        <ul>
          <li>{rich(t("**Account:** your email address and name."))}</li>
          <li>{rich(t("**Store owners and makers:** business name, address, contact person, phone or WhatsApp number, registration number, shop, product and stock details, and photos."))}</li>
          <li>{rich(t("**Activity:** contracts, signatures (typed names with time), invoices, orders, refunds, notifications and a record of actions taken."))}</li>
          <li>{rich(t("**Brand profile** (makers who publish one): brand name, logo, story, city and country, what you make, who your customers are, and your website and Instagram name."))}</li>
          <li>{rich(t("**Messages** between makers and shops: what you write, who sent it and when, whether it has been read, and any report made about a message."))}</li>
          <li>{rich(t("**Shop location:** the map pin a store owner places for their shop."))}</li>
          <li>{rich(t("**Monthly sales reports:** the sales a store reports to a maker for a shelf, and the maker’s confirmation or dispute."))}</li>
          <li>{rich(t("**Technical:** two cookies that are needed for the site to work — one keeps you signed in, one links an anonymous shopper to their own orders — and the IP address used to request a sign-in link (to stop abuse). No advertising or tracking cookies."))}</li>
          <li>{rich(t("**Visit statistics:** Vercel Web Analytics counts page views: the page address (without anything after a “?”), the site you came from, your country, and your browser, device type and operating system. It sets no cookies and doesn’t identify you."))}</li>
          <li>{rich(t("**Error reports:** when a page fails in your browser or on our servers, we record the error message, where in our code it happened and the page address. Email addresses, sign-in links and anything after a “?” are removed before it is stored."))}</li>
        </ul>
        <p>{rich(t("We also keep a **history of changes** to marketplace records (what changed and when), so we can find mistakes and recover data."))}</p>
      </Section>
      <Section n={3} title={t("Why we use it")}>
        <ul>
          <li>{t("To run your account and the contracts and orders you make (performing our agreement with you).")}</li>
          <li>{t("To review stores before they are shown, keep the marketplace safe and screen store owners and makers against sanctions lists (legal obligations and legitimate interest).")}</li>
          <li>{t("To send sign-in links and service messages. We do not send marketing without your consent.")}</li>
          <li>{rich(t("To show your **brand profile** publicly, because you chose to publish it (your consent). You can withdraw it at any time by unpublishing it in your portal."))}</li>
          <li>{rich(t("To deliver **messages** between makers and shops (performing our agreement with you). We do not read messages routinely and never use them for advertising. The InRaf team opens a conversation only when a message is reported to us, to prevent fraud, abuse or payments outside InRaf, or when the law requires it (legitimate interest and legal obligations, including anti-money-laundering rules). Every time the team opens a conversation, it is logged."))}</li>
          <li>{rich(t("To let stores and makers agree each month’s **sales figures** (performing the rental contract)."))}</li>
          <li>{rich(t("To produce **statistics about the marketplace**, such as typical rents or what sells in an area (legitimate interest). We only publish figures for groups large enough that no single person, shop or maker can be identified."))}</li>
          <li>{rich(t("To keep InRaf working and improve it: **error reports** tell us when something breaks, and **visit statistics** tell us which pages are used (legitimate interest). Neither is used to build a profile of you or for advertising."))}</li>
        </ul>
      </Section>
      <Section n={4} title={t("Who sees it")}>
        <ul>
          <li>{t("The people you deal with see your name and the details needed for the contract or order. Registration numbers are only seen by you and InRaf.")}</li>
          <li>{rich(t("**Anyone** can see a published brand profile, and a shop’s map pin together with its listing. Your email address is never shown."))}</li>
          <li>{rich(t("**Messages** are seen by the maker and the shop in the conversation, and by the InRaf team only as described in section 3."))}</li>
          <li>{rich(t("**Sales reports** are seen by the store, the maker on that shelf and InRaf."))}</li>
          <li>{rich(t("**Maps:** when you open a map on InRaf, your browser loads the map images from OpenStreetMap (tile.openstreetmap.org), run by the OpenStreetMap Foundation, which receives your IP address and browser details to send them. Its {policy} applies to that. Nothing is loaded from OpenStreetMap until you view a map."), { policy: <a href="https://osmfoundation.org/wiki/Privacy_Policy" target="_blank" rel="noreferrer" className="text-primary underline">{t("privacy policy")}</a> })}</li>
          <li>{t("Service providers who host and run InRaf for us: Vercel (hosting and visit statistics), Neon (database) and Resend (email, including error alerts to our team). They process data only on our instructions.")}</li>
          <li>{t("Authorities, when the law requires it.")}</li>
        </ul>
        <p>{t("Our providers may store data outside your country (for example in the United States or the EU). Where the law requires, we use safeguards such as standard contractual clauses.")}</p>
      </Section>
      <Section n={5} title={t("How long we keep it")}>
        <p>{t("Account data while your account is open. Contracts, invoices and order records for as long as tax and commercial law require in the relevant country. Sign-in links expire after 15 minutes; sessions after 30 days.")}</p>
        <p>{t("A brand profile until you unpublish or delete it (a private draft stays with your account). Messages for as long as both accounts in the conversation exist; when either account is deleted, the conversation is deleted, unless we must keep a reported message for an investigation or a legal claim. Sales reports as long as the contract records they belong to. The history of changes is kept as long as the records it describes; when we erase your data at your request, we also remove your personal details from that history.")}</p>
        <p>{t("Error reports for up to 6 months. Visit statistics are kept by Vercel only as counts and totals.")}</p>
      </Section>
      <Section n={6} title={t("Your rights")}>
        <p>{rich(t("You can ask to access, correct or delete your data, to receive a copy, or to object to or restrict how we use it. Use the {form} (you get a reference and the date we will answer by) or write to {email}. We answer within one month; if a request is complex we may extend this once and will tell you why. Some records we must keep by law. A request for your data includes your messages and the history of changes about you. You can unpublish your brand profile yourself at any time."), { ...email, form: <Link href="/privacy/data-rights" className="text-primary underline">{t("data rights form")}</Link> })}</p>
        <p>{t("You can also complain to your data protection authority: in the UAE the UAE Data Office, in Egypt the Personal Data Protection Center, in Türkiye the Personal Data Protection Authority (KVKK), in Hungary the NAIH, and in Portugal the CNPD.")}</p>
      </Section>
      <Section n={7} title={t("Children")}>
        <p>{t("InRaf accounts are for adults (18+). Shoppers don’t need an account.")}</p>
      </Section>
      <Section n={8} title={t("Changes")}>
        <p>{t("We will show the date of any change here and ask you to agree again at your next sign-in when the change matters.")}</p>
      </Section>
    </LegalPage>
  );
}

/** Figures from InRaf's pitch deck, each with its public source. Numbers and source titles are data, not translated. */
const ABOUT_FACTS = [
  { value: "120,000+", caption: msg("small grocers and kiosks in Egypt, carrying about three quarters of its retail sales"), source: "BCG, The Future of Traditional Retail in Africa, 2022" },
  { value: null, millions: "3.4", caption: msg("micro businesses in Egypt, and most have no shop of their own"), source: "CAPMAS, c. 2020" },
  { value: "AED 40,000–200,000", caption: msg("a year for a 100 sq ft kiosk in a Dubai mall, before fit-out and staff"), source: "Cushman & Wakefield, Dubai retail rents, Dec 2025" },
] as const;

const ABOUT_STEPS = [
  { title: msg("The shop lists its shelf, free"), body: msg("Size, monthly rent or a share of sales, and its house rules.") },
  { title: msg("A maker finds it and asks"), body: msg("Shops are on a map, close to the maker’s customers. The shop decides whom it accepts and approves every product.") },
  { title: msg("Both sign online"), body: msg("A written agreement with rent, deposit and notice period, built for each country’s law.") },
  { title: msg("Stock sells, both confirm"), body: msg("Customers pay at the shop’s till. Each month the shop reports sales and the maker confirms. Money moves directly between them; InRaf holds none.") },
] as const;

const ABOUT_TEAM = [
  { initials: "MT", name: "Mohamed Tayel", role: msg("Product development") },
  { initials: "AT", name: "Amr Tayel", role: msg("Business & sales") },
  { initials: "JR", name: "Joana Ramos", role: msg("Marketing") },
] as const;

export function About() {
  const p = pricingOf(useStore());
  return (
    <Shell title={t("About InRaf")} back="/">
      <PageTitle title={t("About InRaf")} sub={t("A little shelf, anywhere: neighbourhood shops share space, small makers fill it.")} />
      <div className="mx-auto mt-6 grid max-w-3xl gap-4 md:grid-cols-2">
        <Card className="md:col-span-2" testId="about-story">
          <p className="font-display text-xl font-bold">{t("The shelf that sells nothing")}</p>
          <p className="mt-2 text-sm text-muted-foreground">{t("Every neighbourhood grocery, pharmacy or café has a shelf that sells little or nothing, while the shop still pays rent, electricity and staff for it. Down the street, a home baker or soap maker has good products and nowhere to sell them every day.")}</p>
          <p className="font-display mt-4 text-xl font-bold">{t("Why we started")}</p>
          <p className="mt-2 text-sm text-muted-foreground">{t("Many neighbourhood shops have a shelf they don’t use, and many small makers can’t afford a shop of their own. InRaf brings them together: the shop earns rent from space it already has, the maker gets a place in the neighbourhood, and neighbours find local products.")}</p>
        </Card>

        <div className="md:col-span-2" data-testid="about-facts">
          <p className="font-display text-xl font-bold">{t("The numbers behind it")}</p>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {ABOUT_FACTS.map((f) => (
              <Card key={f.source}>
                <p className="font-display whitespace-nowrap text-xl font-extrabold text-primary" dir="ltr">{f.value ?? t("{n} million", { n: f.millions })}</p>
                <p className="mt-1 text-sm">{t(f.caption)}</p>
                <p className="mt-2 text-xs text-muted-foreground">{t("Source: {source}", { source: f.source })}</p>
              </Card>
            ))}
          </div>
        </div>

        <Card className="md:col-span-2" testId="about-steps">
          <p className="font-display text-xl font-bold">{t("How it works, in four steps")}</p>
          <ol className="mt-3 grid gap-4 md:grid-cols-2">
            {ABOUT_STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
                <span><span className="block font-semibold">{t(s.title)}</span><span className="mt-0.5 block text-sm text-muted-foreground">{t(s.body)}</span></span>
              </li>
            ))}
          </ol>
        </Card>

        <Card>
          <Store className="h-6 w-6 text-primary" />
          <p className="font-display mt-2 font-bold">{t("For store owners")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("List your shop, set your rent or share of sales, approve every product. A contract with a deposit, a notice period and your country’s law protects you.")}</p>
          <Link href="/start?as=owner" className="mt-3 inline-block text-sm font-semibold text-primary underline">{t("List your shop")}</Link>
        </Card>
        <Card>
          <Users className="h-6 w-6 text-primary" />
          <p className="font-display mt-2 font-bold">{t("For makers")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("Rent a shelf near your customers and stock it. Shoppers pay at the store’s till and the store pays you for every sale. InRaf takes no commission on sales; you pay a small monthly service fee on signed rentals, and your first rental is free.")}</p>
          <Link href="/start?as=holder" className="mt-3 inline-block text-sm font-semibold text-primary underline">{t("Find a shelf")}</Link>
        </Card>

        <Card className="md:col-span-2" testId="about-model">
          <p className="font-display text-xl font-bold">{t("How InRaf earns")}</p>
          <p className="mt-2 text-sm"><b>{t("What does it cost a shop?")}</b> <span className="text-muted-foreground">{t("Nothing. Listing shelves is free, and the shop keeps all the rent. InRaf charges shops no fee and takes no commission on sales.")}</span></p>
          <p className="mt-2 text-sm"><b>{t("What does it cost a maker?")}</b> <span className="text-muted-foreground">{p.firstContractFree
            ? t("Browsing and sending requests is free. When a rental is signed, the maker pays the shop's rent directly to the shop, plus InRaf's service fee of {pct}% of the monthly rent (at least {amount} a month). Each maker's first rental on InRaf has no fee. The exact fee is in the offer before you accept.", { pct: p.feePct, amount: usd(p.minMonthly) })
            : t("Browsing and sending requests is free. When a rental is signed, the maker pays the shop's rent directly to the shop, plus InRaf's service fee of {pct}% of the monthly rent (at least {amount} a month). The exact fee is in the offer before you accept.", { pct: p.feePct, amount: usd(p.minMonthly) })}</span></p>
        </Card>

        <Card>
          <MapPin className="h-6 w-6 text-primary" />
          <p className="font-display mt-2 font-bold">{t("Where we are")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("Open to shops and makers in Egypt, Portugal, Hungary, Türkiye and the UAE. InRaf is operated by {operator}.", { operator: operatorLine() })}</p>
        </Card>
        <Card>
          <ShieldCheck className="h-6 w-6 text-primary" />
          <p className="font-display mt-2 font-bold">{t("How we keep it safe")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("Every store is reviewed before it’s shown, accounts are screened against sanctions lists, and contracts, orders and earnings are only visible to the people involved.")}</p>
        </Card>

        <Card className="md:col-span-2" testId="about-team">
          <p className="font-display text-xl font-bold">{t("The team")}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {ABOUT_TEAM.map((m) => (
              <div key={m.name} className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">{m.initials}</span>
                <span><span className="block font-semibold">{m.name}</span><span className="block text-sm text-muted-foreground">{t(m.role)}</span></span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="md:col-span-2">
          <p className="font-display text-xl font-bold">{t("Talk to us")}</p>
          <p className="mt-2 flex items-center gap-2 text-sm"><Mail className="h-4 w-4 text-primary" /><Mailto /></p>
          <p className="mt-3 text-xs text-muted-foreground">{rich(t("Accounts, stores, contracts and records on InRaf are real. Money is paid directly between makers, stores and shoppers; InRaf records it but never holds it. Read the {terms} and the {privacy}."), { terms: <Link href="/terms" className="underline">{t("Terms")}</Link>, privacy: <Link href="/privacy" className="underline">{t("Privacy Policy")}</Link> })}</p>
        </Card>
      </div>
    </Shell>
  );
}
