/**
 * Every detail a shop owner and a maker type, sent through the real API into a real Postgres, then read back as the
 * owner, the maker, another maker, a visitor and InRaf, and compared with the table copy.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { PHOTO, throwsLike, world } from "./helpers";
import { spotsOf, suggestedSize } from "@/lib/spots";
import { buildAgreement } from "@/lib/agreement";
import { addDays, today } from "@/lib/util";
import type { State } from "@/lib/types";

const PNG = PHOTO, photos = [{ url: PNG, kind: "front", source: "owner", addedAt: today() }, { url: PNG, kind: "shelf", source: "owner", addedAt: today() }];
const application = {
  brand: "Mel da Serra", registration: "M-77", restock: "Every Monday",
  products: [{ name: "Honey", price: 9.5, category: "food", certificate: { kind: "food", number: "F-1", issuer: "ASAE", until: addDays(today(), 90) } }, { name: "Mug", price: 12, category: "craft" }],
};
const shopTrust = {
  license: { number: "L-55", issuer: "Lisbon City Hall", until: addDays(today(), 300) }, showRegistration: false, trial: true,
  busy: "Saturday mornings", customers: "Neighbours", sells: "Coffee", payment: "shop", restock: "maker", reports: "monthly",
};

test("nothing typed is dropped in silence, and nothing is claimed that nobody typed", () => {
  const w = world(), shop = () => w.s.shops.find((x) => x.id === w.shopId)!;
  assert.equal(shop().listing.footTraffic, 0, "no made-up number of shoppers");
  throwsLike(() => w.act("updateShopTrust", [w.shopId, { license: { number: " ", issuer: "City Hall" } }], w.owner), /licence number/);
  w.act("updateShopTrust", [w.shopId, { license: { number: "" }, footTraffic: 90, sellsWell: "Gifts" }], w.owner);
  assert.equal(shop().listing.footTraffic, 90); assert.equal(shop().listing.sellsWell, "Gifts");
  w.act("setShopCheck", [w.shopId, "traffic", true], w.admin);
  w.act("updateShopTrust", [w.shopId, { footTraffic: 90 }], w.owner); assert.ok(shop().checks!.traffic);
  w.act("updateShopTrust", [w.shopId, { footTraffic: 95 }], w.owner); assert.ok(!shop().checks!.traffic, "a new number needs a new check");
  for (const n of [-1, 1.5, "90", 1e9]) throwsLike(() => w.act("updateShopTrust", [w.shopId, { footTraffic: n }], w.owner), /whole number/);
  throwsLike(() => w.act("updateShop", [w.shopId, { name: "  " }], w.owner), /name is required/);
  const ask = (products: unknown[]) => w.act("requestContract", [{ shopId: w.shopId, slot: 0, holderId: w.maker.me!.holderId, start: today(), application: { products } }], w.maker);
  throwsLike(() => ask([{ name: "Honey", certificate: { kind: "food", number: "", issuer: "ASAE" } }]), /certificate's number/);
  throwsLike(() => ask([{ name: "", price: 4 }]), /name/);
  assert.equal(w.s.contracts.length, 0);
  ask([{ name: "Honey" }, { name: "" }]);
  assert.equal(w.s.contracts[0]!.application!.products!.length, 1, "an empty row is just an empty row");
});

const url = process.env.TEST_DATABASE_URL ?? "";
test("database: what each side enters is stored and reaches the right people", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  const name = new URL(url).pathname.slice(1);
  assert.match(name, /test/, `refusing to run against database "${name}" (name must contain "test")`);
  const pg = (await import("pg")).default, own = new URL(url); own.pathname = `/${name}_match`;
  const root = new pg.Client({ connectionString: url });
  await root.connect();
  await root.query(`drop database if exists "${name}_match"`); await root.query(`create database "${name}_match"`);
  await root.end();
  Object.assign(process.env, { DATABASE_URL: own.toString(), ADMIN_EMAILS: "team@inraf.test", VITE_SHOP_WALKIN: "on" });
  const { q, closePool, runMirrorCheck, readState } = await import("../server/db");
  const handler = (await import("../server/handler")).default;
  const server = createServer((req: IncomingMessage, res: ServerResponse) => void handler(req, res));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  t.after(async () => { server.close(); server.closeAllConnections(); await closePool(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  type Reply = { ok?: boolean; id?: string; error?: string; state: State; me: { holderId: string } | null; pictures: { product: string; url: string; kind: string }[] };
  const call = async (who: string, path: string, body?: unknown): Promise<Reply> => (await fetch(base + path, {
    method: body ? "POST" : "GET", headers: { ...(who ? { cookie: `inraf_session=${who}` } : {}), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).json() as never;
  const act = async (who: string, action: string, ...args: unknown[]) => { const r = await call(who, `/actions/${action}`, { args }); assert.equal(r.ok, true, `${action}: ${r.error}`); return r; };
  const see = async (who: string) => (await call(who, "/state")).state;
  await readState();
  // The owner's account has no name yet, as after a first sign-in by email.
  for (const [id, full] of [["owner", ""], ["maker", "Rita"], ["rival", "Zed"], ["team", "Team"]]) {
    await q("insert into users (id, email, name) values ($1, $2, $3)", [id, `${id}@inraf.test`, full]);
    await q("insert into sessions (id_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')", [createHash("sha256").update(id!).digest("hex"), id]);
  }

  // ---------- the shop owner ----------
  const spaces = spotsOf("cafe").map((x, i) => ({ id: x.id, active: i < 2, units: 2, price: 40 + i, size: suggestedSize("cafe", x.id) }));
  const business = { name: "Blue Door", type: "Café", country: "PT", city: "Lisbon", address: "Rua B 2", contact: "Ana Silva", phone: "+351 210 000 000", email: "ana@bluedoor.test" };
  await act("owner", "submitOwnerRequest", {
    venue: "cafe", offers: ["rent", "sell"], categories: ["food"], business, spaces: spaces.map((x) => ({ ...x, kind: "counter", label: x.id })), products: [{ name: "Beans", qty: 5, price: 7, category: "food" }], surplus: [], services: [], terms: "Minimum term 3 months.",
    shop: { name: "Blue Door", country: "PT", city: "Lisbon", location: "Rua B 2", business: "4773", width: 5, depth: 5, bricks: [0], tiers: 1, price: 40, categories: ["food", "craft"], restrictions: [], hue: 12, place: "cafe", style: "pt", months: 3, spaces, photos },
  });
  const mine = (await see("owner")).shops.find((x) => x.name === "Blue Door")!, id = mine.id;
  assert.equal(mine.ownerName, "Ana Silva", "the name they typed, not part of their email");
  assert.equal(mine.listing.footTraffic, 0);
  const details = { registration: "PT-900", hours: "Mon–Sat 8:00–20:00", address: "Rua B 2, Lisbon", floorNote: "By the window", terms: { ...mine.terms, months: 3, deposit: 55, noticeDays: 20, graceDays: 4 }, shelf: { ...mine.shelf, capacity: 25 }, photos };
  await act("owner", "updateShop", id, details);
  await act("owner", "updateShopTrust", id, { ...shopTrust, footTraffic: 120, sellsWell: "Gifts" });
  const spot = mine.spaces!.find((x) => x.active)!, spotFacts = { photo: PNG, takenOn: today(), light: true, socket: false, locks: true };
  await act("owner", "setSpotFacts", id, spot.id, spotFacts);

  assert.ok(!(await see("maker")).shops.some((x) => x.id === id), "hidden until InRaf approves it");
  const request = (await see("team")).requests.find((r) => r.shopId === id)!;
  assert.deepEqual(request.business, business); assert.equal(request.products[0]!.name, "Beans");
  await act("team", "setShopStatus", id, "approved", "ok");
  await act("team", "setShopCheck", id, "license", true);

  await act("team", "setShopCheck", id, "spaces", true); await act("team", "setShopCheck", id, "registration", true);
  // Saving the same details again changes nothing, so InRaf's checks stay.
  await act("owner", "updateShopTrust", id, { ...shopTrust, footTraffic: 120, sellsWell: "Gifts" });
  await act("owner", "updateShop", id, details);
  await act("owner", "updateSpaces", id, { spaces });
  assert.deepEqual(Object.keys((await see("owner")).shops.find((x) => x.id === id)!.checks!).sort(), ["license", "registration", "spaces"]);

  const same = (s: State) => {
    const x = s.shops.find((y) => y.id === id)!;
    assert.equal(x.hours, details.hours); assert.equal(x.address, details.address); assert.deepEqual(x.terms, details.terms); assert.equal(x.shelf.capacity, 25);
    assert.equal(x.listing.footTraffic, 120); assert.equal(x.listing.sellsWell, "Gifts"); assert.deepEqual(x.trust!.spots![spot.id], spotFacts);
    for (const k of ["trial", "busy", "customers", "sells", "payment", "restock", "reports"] as const) assert.equal(x.trust![k], shopTrust[k], k);
    assert.deepEqual(x.spaces!.filter((y) => y.active).map((y) => [y.id, y.price]), spaces.filter((y) => y.active).map((y) => [y.id, y.price]));
    return x;
  };
  for (const who of ["owner", "maker", "", "team"]) same(await see(who));
  for (const who of ["maker", ""]) { const x = same(await see(who)); assert.equal(x.registration, ""); assert.equal(x.trust!.license, undefined); assert.equal(x.trust!.licenseOnFile, true); }

  // ---------- the maker ----------
  const makerHolder = (await call("maker", "/state")).me!.holderId;
  const profile = { brand: "Mel da Serra", tagline: "Raw honey", story: "We keep forty hives in the hills north of Lisbon.", kinds: ["honey-jam"], customers: "Families", city: "Mafra", country: "PT", website: "https://mel.test", instagram: "@meldaserra", logo: PNG };
  await act("team", "setFeature", "makerProfiles", true); // a module InRaf switches on
  await act("maker", "setMakerProfile", profile, false, false);
  const { published: _p, updatedAt: _u, publishedAt: _a, ...saved } = (await see("maker")).holders.find((h) => h.id === makerHolder)!.profile!;
  assert.equal(saved.instagram, "meldaserra");
  assert.deepEqual({ ...saved, instagram: "@meldaserra" }, profile);
  assert.ok(!(await see("owner")).holders.some((h) => h.profile?.brand === profile.brand), "a draft stays private");

  await act("maker", "toggleSaved", id); assert.deepEqual((await see("maker")).saved, [id]);
  const cid = (await act("maker", "requestContract", { shopId: id, slot: spot.slots[0], holderId: makerHolder, start: today(), months: 3, expectRent: spot.price, application })).id!;
  for (const [kind, product] of [["product", "Honey"], ["certificate", "Honey"]]) assert.equal((await call("maker", `/requests/${cid}/pictures`, { kind, pictures: [{ product, url: PNG }] })).ok, true);

  for (const who of ["owner", "maker", "team"]) {
    const s = await see(who), c = s.contracts.find((x) => x.id === cid)!;
    assert.deepEqual(c.application, application, who);
    const v = c.versions[0]!, text = JSON.stringify(buildAgreement(c, v));
    for (const x of ["PT-900", "M-77", "Ana Silva", "Rita", "Rua B 2"]) assert.ok(text.includes(x), `the agreement names ${x} (${who})`);
    assert.equal(v.snapshot.terms.deposit, 55); assert.equal(v.snapshot.terms.monthlyRent, spot.price);
    assert.deepEqual((await call(who, `/requests/${cid}/pictures`)).pictures.map((p) => [p.kind, p.product, p.url]), [["product", "Honey", PNG], ["certificate", "Honey", PNG]]);
  }
  const asked = (await see("maker")).shops.find((x) => x.id === id)!;
  assert.equal(asked.registration, "PT-900"); assert.deepEqual(asked.trust!.license, shopTrust.license);
  for (const who of ["rival", ""]) {
    const s = await see(who), all = JSON.stringify(s);
    assert.equal(s.contracts.length, 0); assert.ok(s.tokens.some((x) => x.contractId === cid), "they only see that the space is taken");
    for (const secret of ["M-77", "PT-900", "L-55", "F-1", "ana@bluedoor.test", "+351 210"]) assert.ok(!all.includes(secret), `${who || "visitor"} must not receive ${secret}`);
    assert.notEqual((await call(who, `/requests/${cid}/pictures`)).ok, true);
  }

  // ---------- signed, then the shelf's condition, seen by both ----------
  await act("owner", "sign", cid, "owner", "Ana Silva", false, {});
  await act("team", "approveContract", cid, "Team");
  const c = (await see("maker")).contracts.find((x) => x.id === cid)!;
  await act("maker", "sign", cid, "holder", "Rita", false, { fingerprint: buildAgreement(c, c.versions[0]!).fingerprint });
  await act("owner", "recordHandover", cid, "start", { condition: "marks", units: 12, note: "Scratch on the left" });
  await act("maker", "answerHandover", cid, "start", true, "");
  for (const who of ["owner", "maker"]) {
    const h = (await see(who)).contracts.find((x) => x.id === cid)!.handovers!.start!;
    assert.deepEqual([h.by, h.condition, h.units, h.note, h.confirmed?.by], ["owner", "marks", 12, "Scratch on the left", "holder"]);
  }

  // ---------- the table copy holds the same records, tied to the right shop and maker ----------
  const report = await runMirrorCheck();
  assert.equal(report.ok, true, JSON.stringify(report.differences));
  const row = (await q<{ shop_id: string; holder_id: string; doc: State["contracts"][0] }>("select shop_id, holder_id, doc from mkt_contracts where id = $1", [cid])).rows[0]!;
  assert.deepEqual([row.shop_id, row.holder_id], [id, makerHolder]); assert.deepEqual(row.doc.application, application);
  assert.deepEqual((await q<{ doc: State["shops"][0] }>("select doc from mkt_shops where id = $1", [id])).rows[0]!.doc.trust!.license, shopTrust.license);
});
