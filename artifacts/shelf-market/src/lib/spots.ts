/**
 * The display spots of every kind of place: what the drawing shows, what an owner can offer, and the size each unit
 * starts with. Shared by the pages and the server, so a shop can only offer spots that exist for its kind of place.
 */
import { msg } from "../i18n/core";
import { STREET_EXTRA_AREAS } from "../walkin/spaces";
import type { ShelfType, VenueType } from "./types";

export interface Hotspot {
  id: string; label: string; kind: ShelfType; dims: string;
  /** Default units and monthly price per unit (EUR); the owner can change both. */
  units: number; price: number;
  x: number; y: number; w: number; h: number;
  hint: string;
}

export const SPOTS: Record<VenueType, Hotspot[]> = {
  street: [
    { id: "window", label: msg("Window display"), kind: "window", dims: msg("120 × 40 cm ledge"), units: 2, price: 60, x: 30, y: 170, w: 140, h: 100, hint: msg("Seen from the street by everyone who walks past.") },
    { id: "wall", label: msg("Floating wall shelves"), kind: "eye-level", dims: msg("4 shelves · 90 × 30 cm each"), units: 4, price: 35, x: 245, y: 50, w: 220, h: 220, hint: msg("Eye-level oak shelves for ceramics, bottles and gifts.") },
    { id: "vitrine", label: msg("Glass vitrine counter"), kind: "checkout", dims: msg("Lit case · 6 trays"), units: 3, price: 55, x: 294, y: 294, w: 202, h: 110, hint: msg("Locked, lit case by the till for jewellery and watches.") },
    { id: "corner", label: msg("Brand corner"), kind: "endcap", dims: msg("Alcove · 2 m rail"), units: 1, price: 180, x: 560, y: 108, w: 200, h: 222, hint: msg("A whole alcove for one brand: rail, awning and sign.") },
    { id: "table", label: msg("Central display table"), kind: "endcap", dims: msg("160 × 80 cm top"), units: 2, price: 70, x: 84, y: 340, w: 212, h: 130, hint: msg("The first thing shoppers reach when they come in.") },
  ],
  mall: [
    { id: "storefront", label: msg("Glass storefront window"), kind: "window", dims: msg("3 m frontage · 2 levels"), units: 2, price: 120, x: 40, y: 60, w: 340, h: 70, hint: msg("Facing the mall corridor and its foot traffic.") },
    { id: "promo", label: msg("Promotional wall shelving"), kind: "eye-level", dims: msg("3 shelves · 3 m run"), units: 6, price: 60, x: 50, y: 130, w: 320, h: 180, hint: msg("Steel shelving for packaged goods and gifts.") },
    { id: "island", label: msg("Brand display island"), kind: "endcap", dims: msg("220 × 70 cm island"), units: 2, price: 150, x: 284, y: 360, w: 232, h: 100, hint: msg("Centre of the store, seen from every side.") },
    { id: "kiosk", label: msg("Pop-up kiosk"), kind: "endcap", dims: msg("1.5 × 1 m kiosk"), units: 1, price: 400, x: 606, y: 344, w: 160, h: 122, hint: msg("Short-term pop-ups for launches and seasonal brands.") },
    { id: "checkout", label: msg("Checkout counter"), kind: "checkout", dims: msg("Counter-top and front rail"), units: 3, price: 45, x: 50, y: 370, w: 180, h: 84, hint: msg("Small add-on items every shopper sees while paying.") },
  ],
  airport: [
    { id: "gate", label: msg("Departure-gate stand"), kind: "endcap", dims: msg("120 × 60 cm stand"), units: 2, price: 220, x: 84, y: 350, w: 132, h: 124, hint: msg("Last-minute travel essentials for passengers about to board.") },
    { id: "dutyfree", label: msg("Duty-free wall"), kind: "eye-level", dims: msg("4 shelves · 2.4 m run"), units: 8, price: 140, x: 36, y: 180, w: 248, h: 154, hint: msg("Local specialties and souvenirs for travellers.") },
    { id: "perfume", label: msg("Perfume & beauty gondola"), kind: "endcap", dims: msg("Lit gondola · 2 tiers"), units: 4, price: 180, x: 324, y: 324, w: 152, h: 132, hint: msg("High-value beauty and fragrance, seen from the walkway.") },
    { id: "chiller", label: msg("Snack & drinks chiller"), kind: "fridge", dims: msg("4 chilled shelves"), units: 4, price: 120, x: 594, y: 334, w: 102, h: 140, hint: msg("Packaged snacks and drinks for the flight.") },
    { id: "till", label: msg("Checkout counter"), kind: "checkout", dims: msg("Counter rail · 60 cm"), units: 2, price: 90, x: 472, y: 400, w: 116, h: 72, hint: msg("Chargers, adapters and small gifts while paying.") },
  ],
  hotel: [
    { id: "reception", label: msg("Reception counter display"), kind: "checkout", dims: msg("Counter top · 1 m"), units: 2, price: 90, x: 244, y: 250, w: 312, h: 104, hint: msg("Every guest stops here at check-in and check-out.") },
    { id: "giftshop", label: msg("Gift shop vitrine"), kind: "eye-level", dims: msg("Lit case · 6 trays"), units: 4, price: 110, x: 584, y: 160, w: 182, h: 174, hint: msg("Curated local gifts, jewellery and souvenirs.") },
    { id: "lobbyshelf", label: msg("Lobby wall shelf"), kind: "eye-level", dims: msg("4 shelves · 1.7 m"), units: 4, price: 70, x: 34, y: 70, w: 182, h: 220, hint: msg("Books, ceramics and packaged specialties.") },
    { id: "console", label: msg("Lobby console table"), kind: "endcap", dims: msg("180 × 60 cm"), units: 2, price: 85, x: 114, y: 344, w: 192, h: 126, hint: msg("Seen by guests waiting in the lounge.") },
    { id: "concierge", label: msg("Concierge stand"), kind: "checkout", dims: msg("Small stand · 80 cm"), units: 1, price: 60, x: 464, y: 360, w: 92, h: 114, hint: msg("Travel essentials and last-minute items.") },
  ],
  factory: [
    { id: "outlet", label: msg("Outlet display table"), kind: "endcap", dims: msg("220 × 90 cm"), units: 3, price: 40, x: 64, y: 350, w: 232, h: 124, hint: msg("Factory-direct products for walk-in buyers.") },
    { id: "racks", label: msg("Pallet racking (surplus stock)"), kind: "eye-level", dims: msg("6 bays · 3 levels"), units: 6, price: 50, x: 36, y: 66, w: 434, h: 268, hint: msg("Excess production and overstock, stored and listed.") },
    { id: "clearance", label: msg("Clearance bins"), kind: "endcap", dims: msg("2 bins · 90 × 70 cm"), units: 2, price: 30, x: 334, y: 380, w: 202, h: 94, hint: msg("Seasonal, discontinued and packaging-change stock.") },
    { id: "wholesale", label: msg("Wholesale counter"), kind: "checkout", dims: msg("Trade counter"), units: 1, price: 80, x: 594, y: 380, w: 162, h: 94, hint: msg("Bulk orders from shops and hotels.") },
    { id: "bay", label: msg("Loading-bay collection"), kind: "endcap", dims: msg("Collection point"), units: 1, price: 60, x: 556, y: 50, w: 208, h: 284, hint: msg("Buyers and InRaf couriers collect from here.") },
  ],
  supermarket: [
    { id: "aisle", label: msg("Eye-level aisle shelves"), kind: "eye-level", dims: msg("5 shelves · 2.2 m"), units: 10, price: 30, x: 26, y: 66, w: 228, h: 268, hint: msg("The shelves shoppers see first in the aisle.") },
    { id: "brand", label: msg("Dedicated brand section"), kind: "eye-level", dims: msg("4 shelves · 2.2 m"), units: 4, price: 90, x: 286, y: 66, w: 228, h: 268, hint: msg("A signed section for local or independent brands.") },
    { id: "fridge", label: msg("Chilled cabinet"), kind: "fridge", dims: msg("4 chilled shelves"), units: 4, price: 70, x: 556, y: 66, w: 208, h: 268, hint: msg("Dairy, drinks and chilled specialties.") },
    { id: "endcap", label: msg("Promotional endcap"), kind: "endcap", dims: msg("150 cm endcap"), units: 2, price: 110, x: 54, y: 350, w: 162, h: 124, hint: msg("End of the aisle, seen from two directions.") },
    { id: "checkout", label: msg("Checkout display"), kind: "checkout", dims: msg("Till rail · 1 m"), units: 3, price: 45, x: 510, y: 352, w: 240, h: 122, hint: msg("Impulse buys while shoppers queue.") },
  ],
  cafe: [
    { id: "retail", label: msg("Retail wall shelf"), kind: "eye-level", dims: msg("4 shelves · 2 m"), units: 4, price: 40, x: 34, y: 60, w: 212, h: 216, hint: msg("Coffee beans, tea, honey and packaged treats.") },
    { id: "counter", label: msg("Counter display"), kind: "checkout", dims: msg("Counter top · 1 m"), units: 2, price: 50, x: 440, y: 230, w: 120, h: 70, hint: msg("Small items customers add while ordering.") },
    { id: "pastry", label: msg("Pastry vitrine"), kind: "fridge", dims: msg("Chilled case · 3 trays"), units: 3, price: 60, x: 274, y: 214, w: 162, h: 82, hint: msg("Chilled case for cakes, chocolates and dates.") },
    { id: "corner", label: msg("Take-home corner"), kind: "endcap", dims: msg("Cabinet · 160 cm"), units: 2, price: 55, x: 60, y: 350, w: 182, h: 124, hint: msg("Gift boxes and packaged products to take away.") },
    { id: "window", label: msg("Window ledge"), kind: "window", dims: msg("130 × 30 cm ledge"), units: 1, price: 45, x: 620, y: 200, w: 130, h: 100, hint: msg("Street-facing display by the seating.") },
  ],
  other: [
    { id: "shelf", label: msg("Wall shelves"), kind: "eye-level", dims: msg("4 shelves · 2.4 m"), units: 4, price: 35, x: 54, y: 60, w: 252, h: 216, hint: msg("Any shelving you can free up.") },
    { id: "counter", label: msg("Counter"), kind: "checkout", dims: msg("Counter top · 1 m"), units: 2, price: 45, x: 354, y: 290, w: 212, h: 114, hint: msg("Small items near where customers pay.") },
    { id: "table", label: msg("Display table"), kind: "endcap", dims: msg("160 × 80 cm"), units: 2, price: 60, x: 104, y: 350, w: 212, h: 124, hint: msg("A table or stand in the middle of the space.") },
    { id: "window", label: msg("Window"), kind: "window", dims: msg("140 × 40 cm ledge"), units: 1, price: 50, x: 600, y: 180, w: 140, h: 130, hint: msg("Facing the street or a corridor.") },
  ],
};

/** A spot an owner can offer. The four extra street spots exist in the 3D shop but not in the drawing. */
export type SpotInfo = Omit<Hotspot, "x" | "y" | "w" | "h"> & { extra?: true };

const EXTRA_TEXT: Record<string, Pick<Hotspot, "label" | "kind" | "dims" | "hint">> = {
  xtop: { label: msg("Top shelves"), kind: "eye-level", dims: msg("4 shelves · 90 × 30 cm each"), hint: msg("Eye-level oak shelves for ceramics, bottles and gifts.") },
  xtill: { label: msg("By the till"), kind: "checkout", dims: msg("Counter top · 1 m"), hint: msg("Small items near where customers pay.") },
  xwall: { label: msg("Wall display"), kind: "eye-level", dims: msg("150 × 110 cm of wall"), hint: msg("Flat space on the wall for prints, textiles or a brand picture.") },
  xpav: { label: msg("Pavement stand"), kind: "endcap", dims: msg("80 × 50 cm stand"), hint: msg("Seen from the street by everyone who walks past.") },
};
const EXTRAS: SpotInfo[] = STREET_EXTRA_AREAS.map((x) => ({ id: x.id, units: x.units, price: x.price, ...EXTRA_TEXT[x.id]!, extra: true }));

/** Every spot of a kind of place, in the order they are numbered. */
export const spotsOf = (place: VenueType): SpotInfo[] => [...SPOTS[place], ...(place === "street" ? EXTRAS : [])];

export interface UnitSize { w: number; h: number; d: number }
/** A starting size in cm for ONE unit of each spot. Only a suggestion: the owner checks it before makers see it. */
const SIZES: Record<VenueType, Record<string, [number, number, number]>> = {
  street: { window: [60, 60, 40], wall: [90, 30, 30], vitrine: [50, 25, 40], corner: [200, 200, 60], table: [80, 40, 80], xtop: [90, 30, 30], xtill: [40, 40, 30], xwall: [150, 110, 5], xpav: [80, 80, 50] },
  mall: { storefront: [150, 100, 50], promo: [150, 35, 40], island: [110, 100, 70], kiosk: [150, 200, 100], checkout: [40, 40, 30] },
  airport: { gate: [60, 150, 60], dutyfree: [120, 35, 40], perfume: [60, 40, 40], chiller: [60, 35, 50], till: [30, 40, 25] },
  hotel: { reception: [50, 40, 30], giftshop: [50, 25, 40], lobbyshelf: [170, 30, 30], console: [90, 50, 60], concierge: [80, 60, 40] },
  factory: { outlet: [70, 50, 90], racks: [180, 120, 90], clearance: [90, 60, 70], wholesale: [100, 50, 50], bay: [120, 120, 100] },
  supermarket: { aisle: [110, 35, 40], brand: [220, 35, 40], fridge: [80, 35, 50], endcap: [75, 150, 50], checkout: [33, 40, 25] },
  cafe: { retail: [200, 30, 30], counter: [50, 40, 30], pastry: [90, 25, 45], corner: [80, 100, 40], window: [130, 40, 30] },
  other: { shelf: [240, 30, 30], counter: [50, 40, 30], table: [80, 50, 80], window: [140, 50, 40] },
};
export function suggestedSize(place: VenueType, id: string): UnitSize {
  const [w, h, d] = SIZES[place][id] ?? [90, 35, 40];
  return { w, h, d };
}
