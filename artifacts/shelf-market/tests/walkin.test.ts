/** Spaces with their own rent, the shop walk-in, closing a shop, and what an owner may never change. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { today } from "@/lib/util";
import { spotsOf, suggestedSize } from "@/lib/spots";
import { allSlots, freeCount, freeSlots, fullRent, heldSlots, unitsOf, type SpotInput } from "@/lib/units";
import { groupsOf, spacesOfSpot, spotOfSpace, walkInOf, localRent } from "@/lib/walkin-shop";
import { rentOf } from "@/lib/ops";
import { placeOf } from "@/lib/opportunities";
import { SPACES, type SpaceId } from "@/walkin/spaces";
import { viewFor } from "../server/view";
import { pictureOk } from "../server/pictures";
import { walkinSwitch } from "@/lib/walkin";
import type { Shop, VenueType } from "@/lib/types";
import { PHOTO, person, throwsLike, world } from "./helpers";

const KINDS: [VenueType, number, number][] = [["street", 12, 745], ["mall", 14, 1435], ["airport", 20, 2940], ["hotel", 13, 1130], ["factory", 13, 620], ["supermarket", 23, 1295], ["cafe", 12, 595], ["other", 9, 400]];
/** The owner steps with every spot of the drawing switched on, at the suggested units and rents. */
const allOn = (place: VenueType): SpotInput[] => spotsOf(place).map((h) => ({ id: h.id, active: !h.extra, units: h.units, price: h.price, size: suggestedSize(place, h.id) }));

function spacesWorld(place: VenueType = "cafe", spaces = allOn(place)) {
  const w = world();
  const id = w.act("createShop", [{
    name: "Blue Door", country: "PT", city: "Lisbon", location: "Rua B 2", business: "4773", width: 5, depth: 5, bricks: [0], tiers: 1, price: 50, categories: ["craft"], restrictions: [], hue: 12, place, style: "pt", spaces,
    photos: [{ url: PHOTO, kind: "front", source: "owner", addedAt: today() }, { url: PHOTO, kind: "shelf", source: "owner", addedAt: today() }],
  }], w.owner)!;
  const shop = () => w.s.shops.find((x) => x.id === id)!;
  const approve = () => { w.act("updateShop", [id, { registration: "PT-9" }], w.owner); w.act("setShopStatus", [id, "approved", "ok"], w.admin); };
  const ask = (slot: number, who = w.maker, more: object = {}) => w.act("requestContract", [{ shopId: id, slot, holderId: who.me!.holderId, start: today(), months: 6, expectRent: rentOf(shop(), slot), ...more }], who)!;
  const inputs = (patch: Record<string, Partial<SpotInput>> = {}): SpotInput[] => shop().spaces!.map((x) => ({ id: x.id, active: x.active, units: x.slots.length, price: x.price, size: x.size, ...patch[x.id] }));
  return { ...w, id, shop, approve, ask, inputs };
}
const listTotal = (w: ReturnType<typeof spacesWorld>) => groupsOf(placeOf(w.shop()), w.shop().spaces!, heldSlots(w.s, w.id)).reduce((a, g) => a + g.free.length, 0);

for (const [place, units, rent] of KINDS) test(`${place}: the estimate, the public list, the 3D shop and what makers can request agree`, () => {
  const w = spacesWorld(place); w.approve();
  const input = allOn(place).filter((x) => x.active);
  assert.equal(input.reduce((a, x) => a + x.units, 0), units);
  assert.equal(input.reduce((a, x) => a + x.units * x.price, 0), rent, "owner's estimate");
  assert.equal(unitsOf(w.shop()).length, units); assert.equal(fullRent(w.shop()), rent);
  assert.equal(listTotal(w), units, "public list");
  assert.equal(freeCount(w.s, w.shop()), units);
  const in3d = walkInOf({ id: w.id, name: "x", place, style: "pt", spots: w.shop().spaces!, held: new Set(), tr: (x) => x, taken: "A maker" });
  assert.equal(Object.keys(in3d.spaces).length, 16, "all 16 spaces are sent");
  const only2d = w.shop().spaces!.filter((x) => x.active && !spacesOfSpot(place, x.id).length).reduce((a, x) => a + x.slots.length, 0);
  assert.equal(Object.values(in3d.spaces).reduce((a, x) => a + (x!.forRent ? x!.units ?? 1 : 0), 0) + only2d, units, "3D shop plus spots only in the drawing");
  // Every unit can really be requested, at its own rent, and each request takes exactly one off.
  let left = units;
  for (const slot of allSlots(w.shop())) {
    const cid = w.ask(slot);
    const u = unitsOf(w.shop()).find((x) => x.slot === slot)!;
    const v = w.contract(cid).versions[0]!.snapshot;
    assert.equal(v.terms.monthlyRent, u.price);
    assert.equal(v.shelf.spec.widthCm, u.spot.size.w);
    left -= 1;
    assert.equal(freeCount(w.s, w.shop()), left); assert.equal(listTotal(w), left);
  }
});

test("no 3D space stands for two spots, and tapping one finds its spot", () => {
  for (const [place] of KINDS) {
    const seen = new Set<string>();
    for (const s of spotsOf(place)) for (const id of spacesOfSpot(place, s.id)) { assert.ok(!seen.has(id), `${place} ${id}`); seen.add(id); assert.ok(id in SPACES); assert.equal(spotOfSpace(place, id as SpaceId), s.id); }
  }
});

test("ten units over eight 3D spaces: 2, 2, 1, 1, 1, 1, 1, 1", () => {
  const spot = { id: "wall", active: true, price: 20, size: { w: 30, h: 30, d: 30 }, slots: Array.from({ length: 10 }, (_, i) => i) };
  const place = (["street", "cafe", "mall", "hotel", "factory", "supermarket", "airport", "other"] as VenueType[]).find((p) => spotsOf(p).some((s) => spacesOfSpot(p, s.id).length === 8));
  if (!place) return;
  spot.id = spotsOf(place).find((s) => spacesOfSpot(place, s.id).length === 8)!.id;
  assert.deepEqual(groupsOf(place, [spot], new Set()).map((g) => g.slots.length), [2, 2, 1, 1, 1, 1, 1, 1]);
});

test("unit numbers never move, and a requested unit can't be taken away", () => {
  const w = spacesWorld(); w.approve();
  const first = w.shop().spaces!.find((x) => x.active && x.slots.length > 1)!;
  const slot = first.slots.at(-1)!;
  w.ask(slot);
  w.act("updateSpaces", [w.id, { spaces: w.inputs({ [first.id]: { units: 1, price: first.price + 5 } }) }], w.owner);
  assert.deepEqual(w.shop().spaces!.find((x) => x.id === first.id)!.slots, [slot], "the requested unit is the one that stays");
  w.act("updateSpaces", [w.id, { spaces: w.inputs({ [first.id]: { units: 3 } }) }], w.owner);
  const all = w.shop().spaces!.flatMap((x) => x.slots);
  assert.equal(new Set(all).size, all.length, "no number is used twice");
  throwsLike(() => w.act("updateSpaces", [w.id, { spaces: w.inputs({ [first.id]: { active: false } }) }], w.owner), /rents or has asked/);
  assert.equal(w.contract(w.s.contracts.at(-1)!.id).versions[0]!.snapshot.terms.monthlyRent, first.price, "the request keeps the rent it was made at");
});

test("two makers can't take the same unit, and a changed rent stops the request", () => {
  const w = spacesWorld(); w.approve();
  const slot = freeSlots(w.s, w.shop())[0]!, rent = rentOf(w.shop(), slot);
  w.ask(slot);
  throwsLike(() => w.ask(slot, w.maker2), /just requested by someone else/);
  const next = freeSlots(w.s, w.shop()).at(-1)!, spot = unitsOf(w.shop()).find((u) => u.slot === next)!.spot;
  const seen = rentOf(w.shop(), next);
  w.act("updateSpaces", [w.id, { spaces: w.inputs({ [spot.id]: { price: seen + 10 } }) }], w.owner);
  throwsLike(() => w.ask(next, w.maker2, { expectRent: seen }), /rent for this space has just changed/);
  assert.ok(rent > 0);
  throwsLike(() => w.ask(999, w.maker2), /isn't for rent any more/);
});

test("a space that is switched off can't be requested", () => {
  const w = spacesWorld(); w.approve();
  const spot = w.shop().spaces!.find((x) => x.active)!, slot = spot.slots[0]!;
  w.act("updateSpaces", [w.id, { spaces: w.inputs({ [spot.id]: { active: false } }) }], w.owner);
  throwsLike(() => w.ask(slot), /isn't for rent any more/);
});

test("only the signed-in owner can change spaces or close a shop", () => {
  const w = spacesWorld(); w.approve();
  for (const who of [w.stranger, w.maker, person("other-owner")]) for (const [name, args] of [["updateSpaces", [w.id, { name: "Hacked" }]], ["closeShop", [w.id]], ["reopenShop", [w.id]]] as const) assert.throws(() => w.act(name, [...args], who));
  assert.equal(w.shop().name, "Blue Door"); assert.equal(w.shop().closedAt, undefined);
});

test("an owner can't approve their own shop or give themselves a plan", () => {
  const w = spacesWorld();
  w.act("updateShop", [w.id, { status: "approved", plan: { id: "pro", monthly: 0 }, ownerUserId: "x", seeded: true, hours: "9-5" }], w.owner);
  const s = w.shop();
  assert.equal(s.status, "pending"); assert.equal(s.plan, undefined); assert.equal(s.ownerUserId, "owner"); assert.equal(s.seeded, false); assert.equal(s.hours, "9-5");
  const made = w.act("createShop", [{ ...JSON.parse(JSON.stringify({ name: "B", country: "PT", city: "Lisbon", location: "x", business: "4773", width: 4, depth: 4, bricks: [0], tiers: 1, price: 5, categories: ["craft"], restrictions: [], hue: 1, photos: w.shop().photos })), status: "approved", plan: { id: "pro" } }], w.owner)!;
  const m = w.s.shops.find((x) => x.id === made)!;
  assert.equal(m.status, "pending"); assert.equal(m.plan, undefined);
});

test("a new shop is seen by its owner and InRaf only, until it is approved", () => {
  const w = spacesWorld();
  const sees = (who: typeof w.owner | { me: null }) => viewFor(w.s, who.me as never, "v:x", []).shops.some((x: Shop) => x.id === w.id);
  assert.ok(sees(w.owner)); assert.ok(sees(w.admin)); assert.ok(!sees(w.maker)); assert.ok(!sees({ me: null }));
  w.approve();
  assert.ok(sees(w.maker)); assert.ok(sees({ me: null }));
  w.act("closeShop", [w.id], w.owner);
  assert.ok(!sees({ me: null })); assert.ok(sees(w.owner));
  w.act("reopenShop", [w.id], w.owner);
  assert.ok(sees({ me: null }));
});

test("closing is refused while a request is open or a rental runs, and never deletes", () => {
  const w = spacesWorld(); w.approve();
  const cid = w.ask(freeSlots(w.s, w.shop())[0]!);
  throwsLike(() => w.act("closeShop", [w.id], w.owner), /request is open/);
  w.agree(cid, w.maker);
  throwsLike(() => w.act("closeShop", [w.id], w.owner), /renting there/);
  assert.ok(w.shop());
});

test("a shop with one rent for all shelves works as before", () => {
  const w = world();
  const shop = w.s.shops[0]!;
  assert.equal(shop.spaces, undefined); assert.equal(allSlots(shop).length, 12); assert.equal(rentOf(shop, 3), 80);
  const cid = w.act("requestContract", [{ shopId: shop.id, slot: 3, holderId: w.maker.me!.holderId, start: today() }], w.maker)!;
  assert.match(w.contract(cid).versions[0]!.snapshot.shelf.floorNote, /Spot 2, tier 2/);
  assert.equal(freeCount(w.s, shop), 11);
});

test("application text is trimmed, and pictures must be real pictures", () => {
  const w = spacesWorld(); w.approve();
  const cid = w.ask(freeSlots(w.s, w.shop())[0]!, w.maker, { application: { brand: " Barro ", products: [{ name: "Vase", price: 38 }, { name: "  " }, ...Array(20).fill({ name: "x" })] } });
  const a = w.contract(cid).application!;
  assert.equal(a.brand, "Barro"); assert.equal(a.products!.length, 7); assert.equal(a.products![0]!.price, 38);
  const jpg = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
  assert.equal(pictureOk(jpg), jpg);
  for (const bad of ["data:image/svg+xml;base64,PHN2Zz4=", "data:image/jpeg;base64,PHN2Zz4=", "https://x.test/a.jpg", "data:text/html;base64,/9j/", null, `data:image/jpeg;base64,/9j/${"A".repeat(700_000)}`]) assert.equal(pictureOk(bad), null);
});

test("rents show in the walk-in's own currency; the switch is off in production", () => {
  assert.equal(localRent(60, "pt"), 60); assert.ok(localRent(60, "hu") > 20_000);
  assert.equal(walkinSwitch(undefined, "production"), false);
  assert.equal(walkinSwitch(undefined, "preview"), true);
  assert.equal(walkinSwitch(undefined, undefined), true);
});
