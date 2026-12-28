/**
 * Rentable units. A shop that set up its space spot by spot keeps `spaces`: every unit has its own fixed number
 * (`slot`), spot, rent and size, and the owner's estimate, the public list and maker requests all read these records.
 * Shops listed before that have no `spaces` and keep one rent for every shelf, exactly as before.
 */
import type { Shop, ShopSpot, State, VenueType } from "./types";
import { spotsOf, suggestedSize, type UnitSize } from "./spots";
import { round2 } from "./util";

export const MAX_UNITS_PER_SPOT = 40;
const SIZE_RANGE = [5, 1000] as const;

export interface Unit { slot: number; spot: ShopSpot; /** 1-based position among the spot's units */ n: number; of: number; price: number }

/** Every unit on offer, in spot order. Empty for shops that don't keep spots. */
export const unitsOf = (shop: Shop): Unit[] => (shop.spaces ?? []).filter((x) => x.active)
  .flatMap((spot) => spot.slots.map((slot, i) => ({ slot, spot, n: i + 1, of: spot.slots.length, price: spot.price })));
export const unitAt = (shop: Shop, slot: number) => unitsOf(shop).find((u) => u.slot === slot);
/** The numbers of all shelves a shop offers. */
export const allSlots = (shop: Shop): number[] => (shop.spaces ? unitsOf(shop).map((u) => u.slot) : Array.from({ length: shop.bricks.length * shop.tiers }, (_, i) => i));

export const heldSlots = (st: Pick<State, "tokens">, shopId: string) => new Set(st.tokens.filter((x) => x.shopId === shopId && !x.released).map((x) => x.slot));
export const freeSlots = (st: Pick<State, "tokens">, shop: Shop) => { const held = heldSlots(st, shop.id); return allSlots(shop).filter((x) => !held.has(x)); };
export const freeCount = (st: Pick<State, "tokens">, shop: Shop) => freeSlots(st, shop).length;

/** Approved by InRaf and not closed by its owner: the only shops anyone else sees. */
export const isListed = (shop: Shop) => shop.status === "approved" && !shop.closedAt;

/** Lowest and highest monthly rent on offer. */
export function rentRange(shop: Shop): [number, number] {
  const p = unitsOf(shop).map((u) => u.price);
  return p.length ? [Math.min(...p), Math.max(...p)] : [shop.price, shop.price];
}
/** What the shop would receive a month with every unit rented. The same sum the owner's estimate shows. */
export const fullRent = (shop: Shop) => round2(unitsOf(shop).reduce((a, u) => a + u.price, 0));

/** What an owner sends for one spot. Unit numbers are never sent: the rules below give them out. */
export interface SpotInput { id: string; active: boolean; units: number; price: number; size?: UnitSize }

/**
 * Turn an owner's choices into stored spots. Numbers are never moved: a unit that is rented or requested keeps its
 * number, spot and place in the list, and a new unit gets a number no contract has used.
 */
export function buildSpots(place: VenueType, input: SpotInput[], opts: { prev?: ShopSpot[]; held?: Set<number>; used?: number[]; fail: (m: string) => never }): ShopSpot[] {
  const { prev = [], held = new Set<number>(), used = [], fail } = opts;
  if (!Array.isArray(input)) fail("Check your spaces and try again.");
  const known = spotsOf(place);
  if (input.some((x) => !x || !known.some((k) => k.id === x.id)) || new Set(input.map((x) => x.id)).size !== input.length) fail("Unknown space for this kind of place.");
  let next = Math.max(-1, ...used, ...prev.flatMap((x) => x.slots)) + 1;
  return known.map((k) => {
    const was = prev.find((x) => x.id === k.id), inp = input.find((x) => x.id === k.id);
    if (!inp && was) return was;
    const units = inp?.units ?? k.units, price = round2(Number(inp?.price ?? k.price)), active = inp?.active === true;
    const size = inp?.size ?? was?.size ?? suggestedSize(place, k.id);
    if (!Number.isInteger(units) || units < 1 || units > MAX_UNITS_PER_SPOT) fail(`Each space can have 1 to ${MAX_UNITS_PER_SPOT} units.`);
    if (!(price > 0) || price > 100_000) fail("Rent must be above zero.");
    if (![size.w, size.h, size.d].every((x) => typeof x === "number" && x >= SIZE_RANGE[0] && x <= SIZE_RANGE[1])) fail("Check the size of each space: 5 to 1000 cm.");
    const mine = (was?.slots ?? []).filter((x) => held.has(x));
    if (mine.length && !active) fail("A maker rents or has asked for this space. You can take it off the market when that ends.");
    if (units < mine.length) fail("You can't offer fewer units than are rented or requested.");
    let slots = was?.slots ?? [];
    for (let i = slots.length - 1; slots.length > units && i >= 0; i--) if (!held.has(slots[i]!)) slots = slots.filter((_, j) => j !== i);
    slots = [...slots];
    while (slots.length < units) slots.push(next++);
    return { id: k.id, active, price, size: { w: round2(size.w), h: round2(size.h), d: round2(size.d) }, slots };
  });
}

/** Keep the older one-price fields in step, so the floor plan, search and exports keep working. */
export function syncFromSpots(shop: Shop) {
  const units = unitsOf(shop), n = units.length;
  shop.bricks = units.map((_, i) => i); shop.tiers = 1;
  while (shop.width * shop.depth < n) { if (shop.width <= shop.depth) shop.width += 1; else shop.depth += 1; }
  if (n) shop.price = rentRange(shop)[0];
}

export const spotInfo = (place: VenueType, id: string) => spotsOf(place).find((x) => x.id === id);
