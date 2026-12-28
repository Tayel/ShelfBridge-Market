/** Trust between a shop and a maker: who may say, check and see what. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { viewFor } from "../server/view";
import type { Actor } from "../server/policy";
import { PHOTO, throwsLike, visitor, world } from "./helpers";
import { spotsOf, suggestedSize } from "@/lib/spots";
import { leastMonths } from "@/lib/ops";
import { placeOf } from "@/lib/opportunities";
import { contractStatus, executedVersion } from "@/lib/selectors";
import { rentalFacts, shopFacts, walkInInfo, type Section } from "@/lib/trust-facts";
import { addDays, today } from "@/lib/util";

function setup() {
  const w = world(), place = "cafe" as const;
  const spaces = spotsOf(place).map((x, i) => ({ id: x.id, active: i < 3, units: 2, price: 40, size: suggestedSize(place, x.id) }));
  const id = w.act("createShop", [{ name: "Blue Door", country: "PT", city: "Lisbon", location: "Rua B 2", business: "4773", width: 5, depth: 5, bricks: [0], tiers: 1, price: 40, categories: ["craft", "food"], restrictions: [], hue: 12, place, style: "pt", spaces,
    photos: [{ url: PHOTO, kind: "front", source: "owner", addedAt: today() }, { url: PHOTO, kind: "shelf", source: "owner", addedAt: today() }] }], w.owner)!;
  const shop = () => w.s.shops.find((x) => x.id === id)!;
  w.act("updateShop", [id, { registration: "PT-9" }], w.owner); w.act("setShopStatus", [id, "approved", "ok"], w.admin);
  const spot = shop().spaces!.find((x) => x.active)!;
  const ask = (months = 6, who: Actor = w.maker, slot = spot.slots[0]) => w.act("requestContract", [{ shopId: id, slot, holderId: who.me!.holderId, start: today(), months, expectRent: 40,
    application: { brand: "Mel", registration: "M-77", restock: "Mondays", products: [{ name: "Honey", price: 9, category: "food", certificate: { kind: "food", number: "F-1", issuer: "ASAE", until: addDays(today(), 90), checked: { at: "2020-01-01", by: "me" } } }, { name: "Mug" }] } }], who)!;
  const see = (a: Actor) => viewFor(w.s, a.me, a.principal, []);
  const shopSeen = (a: Actor) => see(a).shops.find((x) => x.id === id)!;
  return { ...w, id, shop, spot, ask, see, shopSeen };
}
const rows = (l: Section[]) => l.flatMap((g) => g.rows);

test("only the owner describes the shop, only InRaf checks it", () => {
  const w = setup();
  w.act("updateShopTrust", [w.id, { license: { number: "L-1" }, busy: "Mornings", trial: true, payment: "shop" }], w.owner);
  w.act("setSpotFacts", [w.id, w.spot.id, { photo: PHOTO, takenOn: today(), light: true }], w.owner);
  for (const who of [w.maker, w.stranger, visitor]) {
    throwsLike(() => w.act("updateShopTrust", [w.id, { busy: "x" }], who), /./);
    throwsLike(() => w.act("setSpotFacts", [w.id, w.spot.id, {}], who), /./);
  }
  for (const who of [w.owner, w.maker, visitor]) throwsLike(() => w.act("setShopCheck", [w.id, "license", true], who), /./);
  throwsLike(() => w.act("setSpotFacts", [w.id, w.spot.id, { photo: PHOTO }], w.owner), /date the photo/);
  throwsLike(() => w.act("setSpotFacts", [w.id, w.spot.id, { photo: PHOTO, takenOn: addDays(today(), 2) }], w.owner), /future/);
  throwsLike(() => w.act("setSpotFacts", [w.id, w.spot.id, { photo: "https://evil.example/x.jpg", takenOn: today() }], w.owner), /Pictures must/);
  throwsLike(() => w.act("setShopCheck", [w.id, "nonsense", true], w.admin), /Unknown check/);
  w.act("setShopCheck", [w.id, "license", true], w.admin);
  assert.equal(w.shop().checks!.license!.at, today());
});

test("an owner can't slip a check or a track record in, and a check lapses when the fact changes", () => {
  const w = setup();
  w.act("updateShopTrust", [w.id, { license: { number: "L-1" }, checks: { visited: { at: today() } }, record: { rentals: 99 } } as never], w.owner);
  w.act("updateShop", [w.id, { checks: { visited: { at: today() } }, record: { rentals: 99 } } as never], w.owner);
  assert.ok(!w.shop().checks?.visited); assert.ok(!w.shop().record);
  w.act("setShopCheck", [w.id, "license", true], w.admin); w.act("setShopCheck", [w.id, "registration", true], w.admin);
  w.act("updateShopTrust", [w.id, { license: { number: "L-2" } }], w.owner);
  assert.ok(!w.shop().checks!.license, "a new licence number needs a new check"); assert.ok(w.shop().checks!.registration);
  w.act("updateShop", [w.id, { registration: "PT-10" }], w.owner);
  assert.ok(!w.shop().checks!.registration);
});

test("registration and licence numbers reach makers who asked, or everyone if the owner says so", () => {
  const w = setup();
  w.act("updateShopTrust", [w.id, { license: { number: "SECRET-L" } }], w.owner);
  w.act("setShopCheck", [w.id, "license", true], w.admin);
  for (const a of [w.maker, w.stranger, visitor]) { const j = JSON.stringify(w.see(a)); assert.ok(!j.includes("SECRET-L"), a.principal); assert.ok(!j.includes("PT-9")); }
  assert.ok(w.shopSeen(visitor).checks!.license!.at, "the check itself is public");
  assert.ok(!JSON.stringify(w.shopSeen(visitor).checks).includes("ADMIN"), "who checked is not");
  assert.ok(rows(shopFacts(w.shopSeen(visitor)).sections).some((r) => /On file with InRaf/.test(r.v)));
  w.ask();
  assert.equal(w.shopSeen(w.maker).registration, "PT-9"); assert.equal(w.shopSeen(w.maker).trust!.license!.number, "SECRET-L");
  assert.ok(!JSON.stringify(w.see(w.stranger)).includes("SECRET-L"));
  w.act("updateShopTrust", [w.id, { license: { number: "SECRET-L" }, showRegistration: true }], w.owner);
  assert.equal(w.shopSeen(visitor).registration, "PT-9"); assert.equal(w.shopSeen(visitor).trust!.license!.number, "SECRET-L");
});

test("a maker's number and certificates reach the shop they asked, nobody else, and can't arrive checked", () => {
  const w = setup(), cid = w.ask();
  assert.ok(!w.contract(cid).application!.products![0]!.certificate!.checked);
  assert.ok(JSON.stringify(w.see(w.owner)).includes("M-77"));
  for (const a of [w.maker2, w.stranger, visitor]) assert.ok(!/M-77|F-1/.test(JSON.stringify(w.see(a))));
  for (const a of [w.owner, w.maker]) throwsLike(() => w.act("setCertificateCheck", [cid, 0, true], a), /./);
  throwsLike(() => w.act("setCertificateCheck", [cid, 1, true], w.admin), /no certificate/);
  w.act("setCertificateCheck", [cid, 0, true], w.admin);
  assert.equal(w.contract(cid).application!.products![0]!.certificate!.checked!.at, today());
});

test("a one-month first rental works only where the shop allows it, and only once", () => {
  const w = setup();
  throwsLike(() => w.ask(1), /at least/);
  const v = setup(); v.act("updateShopTrust", [v.id, { trial: true }], v.owner);
  assert.equal(leastMonths(v.s, v.shop(), v.maker.me!.holderId), 1);
  const cid = v.ask(1); assert.ok(v.contract(cid).versions[0]!.snapshot.terms.end < addDays(today(), 33));
  v.agree(cid, v.maker);
  assert.equal(leastMonths(v.s, v.shop(), v.maker.me!.holderId), v.shop().terms.months);
  assert.equal(leastMonths(v.s, v.shop(), v.maker2.me!.holderId), 1);
});

test("the shelf's condition: one side records, the other confirms or questions, and it then stays", () => {
  const w = setup(), cid = w.ask(), good = { condition: "good", units: 12 };
  throwsLike(() => w.act("recordHandover", [cid, "start", good], w.owner), /signed by both/);
  w.agree(cid, w.maker);
  throwsLike(() => w.act("recordHandover", [cid, "end", good], w.owner), /start of the rental first/);
  throwsLike(() => w.act("recordHandover", [cid, "start", { condition: "damaged", units: 1 }], w.owner), /Describe/);
  throwsLike(() => w.act("recordHandover", [cid, "start", { condition: "good", units: -1 }], w.owner), /Count/);
  w.act("recordHandover", [cid, "start", good], w.owner);
  throwsLike(() => w.act("answerHandover", [cid, "start", true], w.owner), /other side confirms/);
  throwsLike(() => w.act("recordHandover", [cid, "start", { condition: "good", units: 3 }], w.maker), /already recorded/);
  for (const a of [w.stranger, w.maker2, visitor]) throwsLike(() => w.act("answerHandover", [cid, "start", true], a), /./);
  throwsLike(() => w.act("answerHandover", [cid, "start", false, ""], w.maker), /what is different/);
  w.act("answerHandover", [cid, "start", false, "I count 11"], w.maker);
  w.act("recordHandover", [cid, "start", { condition: "good", units: 11 }], w.owner);
  assert.ok(!w.contract(cid).handovers!.start!.disputed);
  w.act("answerHandover", [cid, "start", true], w.maker);
  throwsLike(() => w.act("recordHandover", [cid, "start", good], w.owner), /already confirmed/);
});

test("reviews come only from a real rental, once each, and only the average is public", () => {
  const w = setup(), cid = w.ask();
  throwsLike(() => w.act("addReview", [cid, { stars: 5 }], w.maker), /Reviews open/);
  w.agree(cid, w.maker);
  throwsLike(() => w.act("addReview", [cid, { stars: 5 }], w.maker), /Reviews open/);
  for (const v of w.contract(cid).versions) v.snapshot.terms.start = addDays(today(), -31);
  throwsLike(() => w.act("addReview", [cid, { stars: 6 }], w.maker), /1 to 5/);
  throwsLike(() => w.act("addReview", [cid, { stars: 5 }], w.stranger), /./);
  w.act("addReview", [cid, { stars: 4, text: "PRIVATE WORDS" }], w.maker);
  throwsLike(() => w.act("addReview", [cid, { stars: 1 }], w.maker), /already reviewed/);
  const seen = w.shopSeen(visitor).record!;
  assert.equal(seen.reviews, 1); assert.equal(seen.stars, 4); assert.equal(seen.rentals, 1);
  assert.ok(!JSON.stringify(w.see(visitor)).includes("PRIVATE WORDS"));
});

test("the 3D facts name both sides, the brand, the dates and the certificate, and mark what is only said", () => {
  const w = setup(), cid = w.ask(); w.agree(cid, w.maker);
  const c = w.contract(cid), holder = w.s.holders.find((h) => h.id === c.holderId)!;
  assert.equal(contractStatus(c), "active");
  const f = rentalFacts(w.s, c, w.shop(), holder, "holder"), text = JSON.stringify(f);
  for (const x of ["Mel", "M-77", "PT-9", "F-1", c.ref, holder.name]) assert.ok(text.includes(x), x);
  assert.equal(f.who!.title, "Mel"); assert.equal(f.cert!.title, "Honey"); assert.ok(!f.cert!.ok, "an unchecked certificate has no green mark");
  assert.equal(rows(f.sections).find((r) => r.k === "Maker's business number")!.is, "said");
  assert.ok(f.time!.part < 0.02); assert.ok(executedVersion(c));
  // Without a rental to show, the public walk-in names no maker.
  const pub = JSON.stringify(walkInInfo({ shop: w.shopSeen(visitor), place: placeOf(w.shop()), spots: w.shop().spaces! }));
  assert.ok(!/Mel|M-77|PT-9|F-1/.test(pub));
});
