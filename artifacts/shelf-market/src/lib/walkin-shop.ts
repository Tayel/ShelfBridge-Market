/** How a shop's spots become the 3D walk-in's 16 spaces, and the list makers read. Both come from the same units. */
import { AREA_TO_SPACES, SPACES, STREET_EXTRA_AREAS, type SpaceId } from "../walkin/spaces";
import type { WalkInShop } from "../walkin/ShopWalkIn";
import { LOCAL_CURRENCY } from "./data";
import { spotsOf } from "./spots";
import type { Shop, ShopSpot, ShopStyle, VenueType } from "./types";

export const STYLES: { id: ShopStyle; country: string }[] = [{ id: "pt", country: "PT" }, { id: "hu", country: "HU" }, { id: "tr", country: "TR" }, { id: "eg", country: "EG" }, { id: "ae", country: "AE" }];
export const styleForCountry = (country?: string) => STYLES.find((x) => x.country === country)?.id;
export const styleOf = (shop: Pick<Shop, "style" | "country">): ShopStyle => shop.style ?? styleForCountry(shop.country) ?? "pt";
export const countryOfStyle = (s: ShopStyle) => STYLES.find((x) => x.id === s)!.country;

/** The 3D spaces that stand for a spot. None: the spot is only in the drawing. */
export const spacesOfSpot = (place: VenueType, id: string): SpaceId[] =>
  AREA_TO_SPACES[place]?.[id] ?? (place === "street" ? STREET_EXTRA_AREAS.find((x) => x.id === id)?.spaces : undefined) ?? [];
export const spotOfSpace = (place: VenueType, space: SpaceId) => spotsOf(place).find((x) => spacesOfSpot(place, x.id).includes(space))?.id;

/** Rents are set in euros; the walk-in shows them in the currency of its country. */
export const localRent = (eur: number, style: ShopStyle) => { const c = LOCAL_CURRENCY[countryOfStyle(style)]; return c ? Math.max(1, Math.round(eur * c.perEur)) : eur; };
export const eurFromLocal = (v: number, style: ShopStyle) => { const c = LOCAL_CURRENCY[countryOfStyle(style)]; return c ? Math.round((v / c.perEur) * 100) / 100 : v; };

/** One line of the list: the units of a spot that stand in the same 3D space (or all of them, with no 3D match). */
export interface SpaceGroup { spot: ShopSpot; label: string; /** 1, 2, 3 when a spot is spread over several spaces */ no?: number; space?: SpaceId; slots: number[]; free: number[] }

export function groupsOf(place: VenueType, spots: ShopSpot[], held: Set<number>): SpaceGroup[] {
  return spots.filter((x) => x.active).flatMap((spot) => {
    const label = spotsOf(place).find((x) => x.id === spot.id)?.label ?? spot.id;
    const spaces = spacesOfSpot(place, spot.id), k = Math.max(1, Math.min(spaces.length, spot.slots.length));
    return Array.from({ length: k }, (_, i) => {
      const slots = spot.slots.filter((_, n) => n % k === i);
      return { spot, label, no: k > 1 ? i + 1 : undefined, space: spaces[i], slots, free: slots.filter((x) => !held.has(x)) };
    });
  });
}

/** `tr` translates a spot's name; `taken` is the wording for a space whose units are all rented or requested. */
export function walkInOf(a: { id: string; name: string; place: VenueType; style: ShopStyle; spots: ShopSpot[]; held: Set<number>; tr: (s: string) => string; taken: string; numbered?: boolean }): WalkInShop {
  const spaces: WalkInShop["spaces"] = Object.fromEntries(Object.keys(SPACES).map((k) => [k, { forRent: false }]));
  const names: WalkInShop["names"] = {}, only: SpaceId[] = [];
  const groups = groupsOf(a.place, a.spots, a.held);
  spotsOf(a.place).forEach((info, i) => {
    const ids = spacesOfSpot(a.place, info.id);
    ids.forEach((id, j) => {
      only.push(id);
      const g = groups.find((x) => x.space === id);
      names[id] = a.numbered ? `${i + 1}${ids.length > 1 ? "abcdefgh"[j] : ""} · ${a.tr(info.label)}` : `${a.tr(info.label)}${g ? (g.no ? ` ${g.no}` : "") : ids.length > 1 ? ` ${j + 1}` : ""}`;
      if (!g) return;
      const rent = localRent(g.spot.price, a.style);
      spaces[id] = g.free.length ? { forRent: true, rent, units: g.free.length } : { forRent: true, rent, tenant: { brand: a.taken, products: [] } };
    });
  });
  return { id: a.id, country: a.style, name: a.name, only, names, spaces };
}
