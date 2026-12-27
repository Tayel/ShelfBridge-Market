/**
 * Page titles and descriptions for search engines and shared links. `scripts/seo.mjs` writes them into a real HTML
 * file per address after each build, and the pages set the same ones while you browse.
 */
import { msg } from "../i18n/core";

export interface PageMeta { path: string; title: string; description: string }
export const SITE = "https://inraf.com";
export const PAGES: PageMeta[] = [
  { path: "/", title: msg("Rent shelf space in local shops"), description: msg("InRaf connects independent shops that have a free shelf with small brands that want to sell in a real shop. Starting in Lisbon.") },
  { path: "/for-shops", title: msg("Earn from an empty shelf in your shop"), description: msg("Rent unused shelf space to local makers. List free, choose who you accept, and pay a flat plan only while a shelf is rented.") },
  { path: "/for-makers", title: msg("Sell your products in local shops"), description: msg("Rent a shelf in an independent shop. Compare prices, see your costs before you commit and keep track of every sale.") },
  { path: "/pricing", title: msg("Pricing for shops and makers"), description: msg("Free to list and free to apply. See what shops pay, what makers pay, when, and what happens when a rental ends.") },
  { path: "/faq", title: msg("Questions from shops and makers"), description: msg("Costs, agreements, unsold stock, damage, payments and how a shelf rental ends. Plain answers for both sides.") },
  { path: "/explore", title: msg("Find a shelf to rent"), description: msg("Browse shelves in independent shops by area, type of shop, product and monthly rent.") },
  { path: "/about", title: msg("About InRaf"), description: msg("Why we started InRaf, what we're testing in Lisbon first, and who is behind it.") },
  { path: "/join", title: msg("Join the Lisbon launch"), description: msg("Tell us about your shop or what you make and take part in InRaf's first months in Lisbon.") },
  { path: "/lisbon/rent-shelf-space", title: msg("Rent shelf space in Lisbon"), description: msg("How renting a shelf in a Lisbon shop works, what it costs and how to check that it pays for itself.") },
  { path: "/lisbon/sell-handmade-products", title: msg("Sell handmade products in Lisbon shops"), description: msg("Three ways to get handmade products into Lisbon shops, how the costs compare and what to prepare first.") },
  { path: "/lisbon/retail-space-for-small-brands", title: msg("Retail space for independent brands in Lisbon"), description: msg("Your own shop, a market stall or a shelf in someone else's shop: what each asks of a small brand.") },
  { path: "/lisbon/sell-in-local-stores", title: msg("Get your products into local stores"), description: msg("How to choose a shop, approach the owner, agree fair terms and keep your products selling.") },
  { path: "/lisbon/earn-from-unused-retail-space", title: msg("Earn from unused space in your shop"), description: msg("Which spots in a shop can be rented, how to price them and what to agree before a maker moves in.") },
];
export const metaFor = (path: string) => PAGES.find((x) => x.path === path);
