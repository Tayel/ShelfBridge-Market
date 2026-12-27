/** Practical guides for people searching for shelf space in Lisbon. General advice only: no invented prices or shops. */
import { Link, useParams } from "wouter";
import { ArrowRight } from "lucide-react";
import { Shell } from "@/components/shell";
import NotFound from "./not-found";
import { CtaLink, FinalCall, MakerCalculator, ShopCalculator, usePageMeta } from "@/components/marketing";
import { PAGES } from "@/lib/seo";
import { t, msg } from "@/i18n";

interface Guide { side: "shop" | "maker"; intro: string; parts: { h: string; p?: string; list?: string[] }[] }
export const GUIDES: Record<string, Guide> = {
  "rent-shelf-space": { side: "maker", intro: msg("Renting a shelf means paying a shop a fixed amount each month to display your products. You keep ownership of the stock and decide the price."), parts: [
    { h: msg("What you pay for"), p: msg("The place matters more than the size of the shelf. A small shelf at eye level near the till usually does more for you than a large one at the back. Ask how many people come in on a normal weekday, not only on Saturdays.") },
    { h: msg("Work out the price you can afford"), p: msg("Start from what you earn on one product after its cost. Divide the rent and fee by that figure and you know how many you must sell each month. If the number feels too high for that shop, it probably is.") },
    { h: msg("What to settle in writing"), list: [msg("Rent, deposit and the date each is due"), msg("How long the rental lasts and how much notice each side gives"), msg("How sales are recorded and when the shop pays you"), msg("Who is responsible for damaged or missing products"), msg("What happens to unsold stock at the end")] },
    { h: msg("Start short"), p: msg("Ask for a first term of one to three months. It's long enough to see a pattern and short enough to leave if it doesn't work.") } ] },
  "sell-handmade-products": { side: "maker", intro: msg("Shops usually take handmade products in one of three ways. Each shares the risk differently."), parts: [
    { h: msg("Wholesale"), p: msg("The shop buys your products and sets its own price. You are paid up front, but you earn less on each piece and need enough stock to fill an order.") },
    { h: msg("Consignment"), p: msg("The shop pays you only for what sells and keeps a percentage. You risk no rent, but you wait for your money and the shop has less reason to push slow products.") },
    { h: msg("Renting a shelf"), p: msg("You pay a fixed amount and keep the full price, less any share you agree. It suits products with a healthy margin and makers who want control of the display.") },
    { h: msg("Before you approach a shop"), list: [msg("Six to twelve products that look good together"), msg("Clear prices and labels, with your name and contact"), msg("The product information and safety labels your category requires"), msg("A plan to restock within a week"), msg("Photos of how you would arrange the shelf")] } ] },
  "retail-space-for-small-brands": { side: "maker", intro: msg("A small brand can reach shoppers in person without signing a commercial lease. The right step depends on how much you already know about what sells."), parts: [
    { h: msg("Your own shop"), p: msg("You control everything, and you carry everything: lease, deposit, fit-out, staff and slow months. It makes sense once you know that demand is steady.") },
    { h: msg("Markets and pop-ups"), p: msg("Good for meeting customers and testing prices. You need to be there, and sales stop when you pack up.") },
    { h: msg("A shelf in an established shop"), p: msg("The shop brings its regular customers and staffs the till. You share attention with other products, so the choice of shop is what counts.") },
    { h: msg("Compare on the same terms"), p: msg("For each option, write down the monthly cost, your hours and the sales you need to break even. Choose the one you could keep up for six months.") } ] },
  "sell-in-local-stores": { side: "maker", intro: msg("Shop owners hear many pitches. A short, prepared one that fits their customers stands out."), parts: [
    { h: msg("Choose five shops, not fifty"), p: msg("Visit each one as a customer. Look at prices, what is missing on the shelves and who comes in. Your products should sit comfortably next to what is already there.") },
    { h: msg("Make it easy to say yes"), list: [msg("Bring samples and one page with prices"), msg("Suggest one spot in the shop and how it would look"), msg("Offer a short trial with a clear end date"), msg("Say how often you will restock")] },
    { h: msg("Agree on fair terms"), p: msg("Fixed rent is simple and lets you keep more as sales grow. A share of sales costs less in a slow month. Some shops combine both. Work out the total for a slow month and a good one before you choose.") },
    { h: msg("Keep it selling"), p: msg("Check the shelf every week or two. Move what sells to the best spot, replace what doesn't and tell the staff the story behind each product.") } ] },
  "earn-from-unused-retail-space": { side: "shop", intro: msg("Most shops have a spot that earns little: a dusty shelf, an empty corner, a window nobody updates. A maker may be glad to pay for it."), parts: [
    { h: msg("Find the right spot"), p: msg("Look for a place customers walk past that you could empty this week. Measure it, clean it and photograph it in daylight. Don't give up a shelf that already sells well.") },
    { h: msg("Set a price"), p: msg("Two questions help. What does this spot earn you now? And how many products would a maker have to sell to cover the rent? If the answer is more than a few a week, start lower.") },
    { h: msg("Check before you start"), list: [msg("Your lease allows you to share or sublet part of the space"), msg("Your insurance covers products that belong to someone else"), msg("Your accountant knows how to record rent and sales made for a maker"), msg("You can record each sale at the till separately")] },
    { h: msg("Choose makers who fit"), p: msg("Ask for photos, prices and how often they restock. Two makers whose products go together do more for a shop than five who don't.") } ] },
};

export default function Lisbon() {
  const { slug = "" } = useParams<{ slug: string }>();
  const g = GUIDES[slug]; const m = usePageMeta(`/lisbon/${slug}`);
  if (!g || !m) return <NotFound />;
  return (
    <Shell title={t(m.title)}>
      <article className="mx-auto max-w-3xl pt-4 md:pt-10" data-testid={`guide-${slug}`}>
        <h1 className="font-display text-balance text-[2.6rem] font-extrabold leading-[1] tracking-[-0.02em] md:text-6xl">{t(m.title)}</h1>
        <p className="mt-6 text-xl text-muted-foreground">{t(g.intro)}</p>
        {g.parts.map((x) => <section key={x.h} className="mt-10"><h2 className="font-display text-2xl font-bold md:text-3xl">{t(x.h)}</h2>{x.p && <p className="mt-3 text-lg">{t(x.p)}</p>}{x.list && <ul className="mt-3 list-disc space-y-2 ps-6 text-lg">{x.list.map((l) => <li key={l}>{t(l)}</li>)}</ul>}</section>)}
      </article>
      <section className="mt-16"><h2 className="font-display mb-6 text-3xl font-bold">{t("Try it with your own numbers")}</h2>{g.side === "shop" ? <ShopCalculator /> : <MakerCalculator />}</section>
      <section className="mt-16"><h2 className="font-display text-2xl font-bold">{t("More guides")}</h2>
        <ul className="mt-4 divide-y divide-border border-y border-border">{PAGES.filter((x) => x.path.startsWith("/lisbon/") && x.path !== `/lisbon/${slug}`).map((x) => <li key={x.path}><Link href={x.path} className="flex items-center justify-between gap-4 py-4 font-semibold hover:text-primary">{t(x.title)}<ArrowRight className="h-4 w-4 shrink-0" /></Link></li>)}</ul>
      </section>
      <FinalCall title={t("Starting in Lisbon")} text={t("InRaf is signing its first shops and makers. Tell us about yours.")}><CtaLink href={`/join?as=${g.side}`}>{t("Join the Lisbon launch")}</CtaLink><CtaLink href={g.side === "shop" ? "/for-shops" : "/for-makers"} tone="light">{t("How it works")}</CtaLink></FinalCall>
    </Shell>
  );
}
