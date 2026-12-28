/** Sample facts for the five demo shops, run through the same code as real ones. Every number is marked SAMPLE. */
import { SPACES, type SpaceId } from "../walkin/spaces";
import { t } from "../i18n/core";
import { DEMO_NAMES } from "./demo-names";
import { rentalFacts, shopFacts, spotFacts, type WalkInInfo, EVEN } from "./trust-facts";
import { countryOfStyle } from "./walkin-shop";
import { addDays, addMonths, today } from "./util";
import type { Contract, Holder, Shop, ShopStyle, State } from "./types";

export type DemoMakers = Partial<Record<SpaceId, [string, string, ...[string, number][]]>>;
const CITY: Record<ShopStyle, string> = { pt: "Lisbon", hu: "Budapest", tr: "Istanbul", eg: "Cairo", ae: "Dubai" };

export function demoInfo(style: ShopStyle, makers: DemoMakers): WalkInInfo {
  const day = today(), from = addDays(addMonths(day, -2), -6), at = (n: number) => addDays(day, -n), end = addMonths(from, 6), sample = t("Sample facts, to show what a real shop shares. Nobody here is real.");
  const shop = {
    id: "demo", name: DEMO_NAMES[style], ownerName: t("Sample owner"), country: countryOfStyle(style), city: t(CITY[style]), address: t("Sample street 12"), registration: "SAMPLE-204881", hours: "9:00–19:00",
    listing: { footTraffic: 220 }, terms: { months: 3, deposit: 60, graceDays: 5, lateFeePct: 5, noticeDays: 30 }, checks: { registration: { at: at(80) }, license: { at: at(80) }, visited: { at: at(74) }, spaces: { at: at(74) } },
    trust: { license: { number: "SAMPLE-L-5521", until: addMonths(day, 14) }, busy: t("Weekdays 8:00–10:00 and Saturday mornings"), customers: t("Neighbours, office workers and visitors"), payment: "shop", restock: "maker", reports: "weekly", trial: true },
    record: { rentals: 9, finished: 5, reviews: 4, stars: 4.8 },
  } as unknown as Shop;
  const about = shopFacts(shop); about.key = sample;
  const spaces: WalkInInfo["spaces"] = {};
  let n = 0;
  for (const id of Object.keys(SPACES) as SpaceId[]) {
    const [w, d, h] = SPACES[id].cm, size = { w, d, h }, m = makers[id];
    if (!m) { const f = spotFacts({ ...shop, trust: { spots: { [id]: { light: true, socket: id === "till" || id === "cor", locks: id === "vit" } } } } as Shop, { id, active: true, price: 45, size, slots: [0] }); spaces[id] = { ...f, sections: f.sections.slice(0, 1), key: sample }; continue; }
    n += 1;
    const [brand, , ...goods] = m, holder = { id: "demo-h", name: t("Sample maker {n}", { n }), registration: "", record: { rentals: 2, finished: 1, reviews: 1, stars: 5, due: 3, onTime: 3 } } as unknown as Holder;
    const c = {
      id: `demo-${id}`, ref: `SAMPLE-${100 + n}`, tokenId: "", shopId: "demo", holderId: "demo-h", createdAt: from,
      versions: [{ v: 1, status: "executed", snapshot: { store: { registration: shop.registration }, holder: { registration: "" }, shelf: { spec: { widthCm: w, depthCm: d, heightCm: h } }, terms: { start: from, end, monthlyRent: 45 } } }],
      application: { brand, registration: `SAMPLE-M-${310 + n}`, restock: t("Every Monday"), products: goods.map(([name], i) => ({ name, certificate: i ? undefined : { kind: "safety", number: `SAMPLE-C-${70 + n}`, until: addMonths(day, 9), checked: { at: at(58) } } })) },
      handovers: { start: { by: "owner", at: from, condition: "good", units: 12 + n, confirmed: { at: from, by: "holder" } } },
    } as unknown as Contract;
    const inv = [0, 1, 2, 3].map((i) => ({ contractId: c.id, kind: "rent", total: 45, dueDate: addMonths(from, i), paidAt: i < 3 ? addMonths(from, i) : undefined }));
    spaces[id] = { ...rentalFacts({ invoices: inv } as unknown as State, c, shop, holder, "admin"), open: false, key: sample };
    // Rents in the demo are in each country's own currency, so the euro lines of a real rental are left out.
    spaces[id]!.sections = spaces[id]!.sections.map((g, i) => (i === 1 ? { ...g, rows: g.rows.filter((r) => r.k === t("Rent paid")) } : g));
  }
  return { even: EVEN(), shop: about, spaces };
}
