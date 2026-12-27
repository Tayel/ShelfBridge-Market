/**
 * Sample (illustration) records versus real marketplace data.
 *
 * The live site still shows the sample stores and makers from `seed.ts` as examples, so visitors can see what a
 * shelf looks like before real shops join. They are not real businesses. Anything that counts, reports or learns
 * from the marketplace must leave them out: the admin overview, the compliance feed for the In-Raf FinCrime OS,
 * and InRaf Intelligence (feature stage 3). Use `realState()` for those and `sampleState()` when the samples
 * are wanted on purpose, labelled as illustration.
 *
 * The rule:
 * - a sample store is one with `seeded: true` (every store in `SEED_SHOPS` and `LEGACY_SEEDS`);
 * - a sample maker is one with `seeded: true`, or any maker from `SEED_HOLDERS` (that includes the browser demo's
 *   own "You (demo holder)", which is not flagged as seeded because the browser-only demo treats it as the viewer);
 * - every other record (shelf, contract, rent invoice, product, sale, ledger line, case, delivery, stock movement,
 *   sales report, service fee, application) is a sample when its store or its maker is a sample.
 *
 * For SQL on the table copy (`server/mirror.ts`, `mkt_*` tables), the same rule is: leave out `mkt_shops` and
 * `mkt_makers` rows whose `doc->>'seeded' = 'true'` or whose id is in `SAMPLE_MAKER_IDS`, and every other row whose
 * `shop_id` or `holder_id` is one of those ids.
 *
 * Notices and the audit trail are logs, not marketplace data: they stay whole in both views.
 */
import type { State } from "./types";
import { LEGACY_SEEDS, SEED_HOLDERS, SEED_SHOPS } from "./seed";

export const SAMPLE_SHOP_IDS: readonly string[] = [...new Set([...SEED_SHOPS, ...LEGACY_SEEDS].map((x) => x.id))];
export const SAMPLE_MAKER_IDS: readonly string[] = SEED_HOLDERS.map((x) => x.id);

export interface SampleIds { shops: Set<string>; makers: Set<string> }

export function sampleIds(s: Pick<State, "shops" | "holders">): SampleIds {
  return {
    shops: new Set([...SAMPLE_SHOP_IDS, ...s.shops.filter((x) => x.seeded).map((x) => x.id)]),
    makers: new Set([...SAMPLE_MAKER_IDS, ...s.holders.filter((x) => x.seeded).map((x) => x.id)]),
  };
}

/** True when a record belongs to a sample store or a sample maker. */
export function isSampleRecord(ids: SampleIds, r: { shopId?: string | null; holderId?: string | null }): boolean {
  return (!!r.shopId && ids.shops.has(r.shopId)) || (!!r.holderId && ids.makers.has(r.holderId));
}

function split(s: State, keepSamples: boolean): State {
  const ids = sampleIds(s);
  const keep = (r: { shopId?: string | null; holderId?: string | null }) => isSampleRecord(ids, r) === keepSamples;
  const contracts = s.contracts.filter(keep);
  const contractIds = new Set(contracts.map((c) => c.id));
  return {
    ...s,
    shops: s.shops.filter((x) => ids.shops.has(x.id) === keepSamples),
    holders: s.holders.filter((x) => ids.makers.has(x.id) === keepSamples),
    tokens: s.tokens.filter(keep),
    contracts,
    invoices: s.invoices.filter((i) => contractIds.has(i.contractId)),
    listings: s.listings.filter(keep),
    orders: s.orders.filter(keep),
    ledger: s.ledger.filter(keep),
    requests: (s.requests ?? []).filter((r) => keep({ shopId: r.shopId ?? null })),
    cases: (s.cases ?? []).filter(keep),
    deliveries: (s.deliveries ?? []).filter(keep),
    movements: (s.movements ?? []).filter(keep),
    salesReports: (s.salesReports ?? []).filter(keep),
    planInvoices: (s.planInvoices ?? []).filter(keep),
    serviceFees: (s.serviceFees ?? []).filter(keep),
    saved: (s.saved ?? []).filter((id) => ids.shops.has(id) === keepSamples),
  };
}

/** The marketplace without any sample store, maker or activity: the only input for counts, reports and intelligence. */
export const realState = (s: State): State => split(s, false);

/** Only the sample stores, makers and their activity, for illustration. */
export const sampleState = (s: State): State => split(s, true);

/** How many sample records were set aside, for a one-line note next to real figures. */
export function sampleCounts(s: State) {
  const x = sampleState(s);
  return { shops: x.shops.length, makers: x.holders.length, contracts: x.contracts.length, sales: x.orders.length };
}
