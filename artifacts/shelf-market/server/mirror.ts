/**
 * Stage 1 of moving the marketplace out of one JSON document: a table copy ("mirror") kept in step with it.
 *
 * The document in `app_state` stays the single source of truth; nothing reads the mirror yet. Every change to the
 * document also writes the records that changed into one table per kind of record (shops, shelves, contracts…),
 * inside the same transaction, plus one row per change in `mkt_history`, which can only be added to. A daily check
 * compares every table with the document. Once the two have agreed for long enough, later stages can start
 * reading from the tables, one module at a time.
 *
 * Safety: the mirror can never break a change to the marketplace. Its writes run in a savepoint; if they fail,
 * only the savepoint is rolled back, the change still commits, the error is recorded in `mkt_mirror`, and the
 * next change (or the daily check) rebuilds the mirror from the document. `MIRROR_WRITES=off` turns it off.
 *
 * Every table has the same shape: the record's id, a few columns for searching (shop, maker, shelf, contract,
 * product, status, date, amount), and `doc`, the record exactly as it is in the document.
 */
import type pg from "pg";

type Client = Pick<pg.PoolClient, "query">;
type Raw = Record<string, unknown>;
type Rec = Record<string, unknown>;

export interface MirrorRow {
  id: string; shop_id: string | null; holder_id: string | null; token_id: string | null; contract_id: string | null;
  listing_id: string | null; status: string | null; at: string | null; amount: number | null; doc: string;
}
type Cols = Partial<Omit<MirrorRow, "id" | "doc">>;

const s = (v: unknown) => (typeof v === "string" && v ? v : null);
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const when = (v: unknown) => { if (typeof v !== "string" || !v) return null; const t = Date.parse(v); return Number.isNaN(t) ? null : new Date(t).toISOString(); };
const latest = (c: Rec) => { const v = Array.isArray(c.versions) ? (c.versions as Rec[]) : []; return v[v.length - 1] ?? {}; };
const billStatus = (x: Rec) => (x.voidedAt ? "void" : x.waived ? "waived" : x.paidAt ? "paid" : x.reported ? "reported" : "due");

/** Which document list goes to which table, and how its search columns are filled. */
export const COLLECTIONS: { key: string; table: string; cols: (x: Rec) => Cols }[] = [
  { key: "shops", table: "mkt_shops", cols: (x) => ({ status: s(x.status), at: when(x.createdAt), amount: n(x.price) }) },
  { key: "tokens", table: "mkt_shelves", cols: (x) => ({ shop_id: s(x.shopId), holder_id: s(x.holderId), contract_id: s(x.contractId), status: s(x.stage), at: when(x.createdAt), amount: n(x.rent) }) },
  { key: "holders", table: "mkt_makers", cols: (x) => ({ status: s(x.verification) }) },
  { key: "contracts", table: "mkt_contracts", cols: (x) => ({ shop_id: s(x.shopId), holder_id: s(x.holderId), token_id: s(x.tokenId), status: x.terminatedAt ? "terminated" : s(latest(x).status), at: when(x.createdAt) }) },
  { key: "invoices", table: "mkt_rent_invoices", cols: (x) => ({ contract_id: s(x.contractId), status: billStatus(x), at: when(x.dueDate), amount: n(x.total) }) },
  { key: "listings", table: "mkt_listings", cols: (x) => ({ shop_id: s(x.shopId), holder_id: s(x.holderId), token_id: s(x.tokenId), status: s(x.status), at: when(x.createdAt), amount: n(x.retail) }) },
  { key: "orders", table: "mkt_orders", cols: (x) => ({ shop_id: s(x.shopId), holder_id: s(x.holderId), token_id: s(x.tokenId), contract_id: s(x.contractId), listing_id: s(x.listingId), status: s(x.payment), at: when(x.createdAt), amount: n(x.gross) }) },
  { key: "ledger", table: "mkt_ledger", cols: (x) => ({ shop_id: s(x.shopId), holder_id: s(x.holderId), token_id: s(x.tokenId), contract_id: s(x.contractId), listing_id: s(x.listingId), status: s(x.type), at: when(x.at), amount: n(x.amount) }) },
  { key: "notifications", table: "mkt_notices", cols: (x) => ({ status: s(x.role), at: when(x.at) }) },
  { key: "audit", table: "mkt_audit", cols: (x) => ({ status: s(x.action), at: when(x.at) }) },
  { key: "requests", table: "mkt_applications", cols: (x) => ({ shop_id: s(x.shopId), status: s(x.status), at: when(x.createdAt) }) },
  { key: "cases", table: "mkt_cases", cols: (x) => ({ shop_id: s(x.shopId), holder_id: s(x.holderId), token_id: s(x.tokenId), listing_id: s(x.listingId), status: s(x.status), at: when(x.createdAt) }) },
  { key: "deliveries", table: "mkt_deliveries", cols: (x) => ({ shop_id: s(x.shopId), holder_id: s(x.holderId), token_id: s(x.tokenId), status: s(x.status), at: when(x.createdAt) }) },
  { key: "movements", table: "mkt_stock_movements", cols: (x) => ({ shop_id: s(x.shopId), holder_id: s(x.holderId), token_id: s(x.tokenId), listing_id: s(x.listingId), status: s(x.type), at: when(x.at), amount: n(x.qty) }) },
  { key: "salesReports", table: "mkt_sales_reports", cols: (x) => ({ shop_id: s(x.shopId), holder_id: s(x.holderId), token_id: s(x.tokenId), contract_id: s(x.contractId), status: s(x.status), at: when(typeof x.month === "string" ? `${x.month}-01` : null) }) },
  { key: "planInvoices", table: "mkt_plan_invoices", cols: (x) => ({ shop_id: s(x.shopId), status: billStatus(x), at: when(x.periodStart), amount: n(x.amount) }) },
  { key: "serviceFees", table: "mkt_service_fees", cols: (x) => ({ shop_id: s(x.shopId), holder_id: s(x.holderId), contract_id: s(x.contractId), status: billStatus(x), at: when(x.dueDate), amount: n(x.amount) }) },
];
/** Everything else in the document (fee settings, feature switches, counters…), one row per field. */
export const SETTINGS_TABLE = "mkt_settings";
export const MIRROR_TABLES = [...COLLECTIONS.map((c) => c.table), SETTINGS_TABLE];
const COLLECTION_KEYS = new Set(COLLECTIONS.map((c) => c.key));
const SEARCH_COLS = ["shop_id", "holder_id", "token_id", "contract_id", "listing_id", "status", "at", "amount"] as const;

const tableSql = (t: string) => `
create table if not exists ${t} (
  id text primary key, shop_id text, holder_id text, token_id text, contract_id text, listing_id text,
  status text, at timestamptz, amount numeric, doc jsonb not null, version bigint not null
);`;
const indexSql = (t: string, col: string) => `create index if not exists ${t}_${col}_idx on ${t} (${col});`;

export const MIRROR_SCHEMA = `
${MIRROR_TABLES.map(tableSql).join("\n")}
${COLLECTIONS.flatMap((c) => ["shop_id", "holder_id"].map((col) => indexSql(c.table, col))).join("\n")}
create table if not exists mkt_mirror (
  id int primary key, version bigint not null default 0, synced_at timestamptz, error text, error_at timestamptz,
  checked_at timestamptz, check_ok boolean, check_detail jsonb
);
create table if not exists mkt_history (
  id bigserial primary key, at timestamptz not null default now(), version bigint not null, entity text not null,
  entity_id text not null, op text not null, source text not null, doc jsonb, redacted_at timestamptz
);
create index if not exists mkt_history_entity_idx on mkt_history (entity, entity_id, id);
create or replace function mkt_history_guard() returns trigger language plpgsql as $guard$
begin
  -- Rows are only ever added. The one exception is blanking a record's personal details to honour an erasure
  -- request, which needs the session setting inraf.history_redaction = 'on' and must leave everything else as it was.
  if tg_op = 'UPDATE' and current_setting('inraf.history_redaction', true) = 'on' and new.redacted_at is not null
     and new.id = old.id and new.at = old.at and new.version = old.version and new.entity = old.entity
     and new.entity_id = old.entity_id and new.op = old.op and new.source = old.source then
    return new;
  end if;
  raise exception 'mkt_history can only be added to';
end
$guard$;
create or replace trigger mkt_history_append_only before update or delete on mkt_history for each row execute function mkt_history_guard();
create or replace trigger mkt_history_no_truncate before truncate on mkt_history for each statement execute function mkt_history_guard();
`;

/** JSON with keys sorted, so a record compares equal however Postgres or JavaScript happened to order its keys. */
export function canon(v: unknown): string {
  if (v === null || typeof v !== "object") return typeof v === "number" && !Number.isFinite(v) ? "null" : JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined || typeof x === "function" ? "null" : canon(x))).join(",")}]`;
  const o = v as Rec;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined && typeof o[k] !== "function").map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join(",")}}`;
}

export type Projection = Map<string, Map<string, MirrorRow>>;

/** The rows the mirror should hold for this document. Tolerates old documents with missing lists. */
export function project(doc: Raw): Projection {
  const out: Projection = new Map();
  for (const c of COLLECTIONS) {
    const rows = new Map<string, MirrorRow>();
    const list = Array.isArray(doc[c.key]) ? (doc[c.key] as unknown[]) : [];
    for (const x of list) {
      if (!x || typeof x !== "object" || typeof (x as Rec).id !== "string" || !(x as Rec).id) continue;
      const r = x as Rec;
      const cols = c.cols(r);
      rows.set(r.id as string, { id: r.id as string, shop_id: null, holder_id: null, token_id: null, contract_id: null, listing_id: null, status: null, at: null, amount: null, ...cols, doc: canon(r) });
    }
    out.set(c.table, rows);
  }
  const settings = new Map<string, MirrorRow>();
  for (const k of Object.keys(doc).sort()) {
    if (COLLECTION_KEYS.has(k) || doc[k] === undefined) continue;
    settings.set(k, { id: k, shop_id: null, holder_id: null, token_id: null, contract_id: null, listing_id: null, status: null, at: null, amount: null, doc: canon(doc[k]) });
  }
  out.set(SETTINGS_TABLE, settings);
  return out;
}

export interface TableDiff { table: string; inserts: MirrorRow[]; updates: MirrorRow[]; deletes: string[] }

/** What has to change to turn `from` into `to`. Records are compared by their full content. */
export function diff(from: Map<string, Map<string, { doc: string }>>, to: Projection): TableDiff[] {
  return MIRROR_TABLES.map((table) => {
    const a = from.get(table) ?? new Map<string, { doc: string }>();
    const b = to.get(table) ?? new Map<string, MirrorRow>();
    const d: TableDiff = { table, inserts: [], updates: [], deletes: [] };
    for (const [id, row] of b) { const old = a.get(id); if (!old) d.inserts.push(row); else if (old.doc !== row.doc) d.updates.push(row); }
    for (const id of a.keys()) if (!b.has(id)) d.deletes.push(id);
    return d;
  }).filter((d) => d.inserts.length || d.updates.length || d.deletes.length);
}

/** Read what the mirror tables hold now, in the same form as `project`. */
async function readMirror(c: Client): Promise<Map<string, Map<string, { doc: string }>>> {
  const out = new Map<string, Map<string, { doc: string }>>();
  for (const t of MIRROR_TABLES) {
    const r = await c.query<{ id: string; doc: unknown }>(`select id, doc from ${t}`);
    out.set(t, new Map(r.rows.map((x) => [x.id, { doc: canon(x.doc) }])));
  }
  return out;
}

const CHUNK = 200;
async function apply(c: Client, changes: TableDiff[], version: number, source: string) {
  for (const d of changes) {
    const rows = [...d.inserts, ...d.updates];
    const cols = ["id", ...SEARCH_COLS, "doc", "version"];
    for (let i = 0; i < rows.length; i += CHUNK) {
      const vals: unknown[] = [];
      const tuples = rows.slice(i, i + CHUNK).map((r) => {
        const v = [r.id, ...SEARCH_COLS.map((k) => r[k]), r.doc, version];
        return `(${v.map((x, j) => { vals.push(x); return `$${vals.length}${cols[j] === "doc" ? "::jsonb" : ""}`; }).join(", ")})`;
      });
      await c.query(`insert into ${d.table} (${cols.join(", ")}) values ${tuples.join(", ")}
        on conflict (id) do update set ${cols.slice(1).map((k) => `${k} = excluded.${k}`).join(", ")}`, vals);
    }
    if (d.deletes.length) await c.query(`delete from ${d.table} where id = any($1::text[])`, [d.deletes]);
    const hist = [
      ...d.inserts.map((r) => ["insert", r.id, r.doc] as const),
      ...d.updates.map((r) => ["update", r.id, r.doc] as const),
      ...d.deletes.map((id) => ["delete", id, null] as const),
    ];
    for (let i = 0; i < hist.length; i += CHUNK) {
      const vals: unknown[] = [];
      const tuples = hist.slice(i, i + CHUNK).map(([op, id, doc]) => {
        vals.push(version, d.table, id, op, source, doc);
        const b = vals.length - 6;
        return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}::jsonb)`;
      });
      await c.query(`insert into mkt_history (version, entity, entity_id, op, source, doc) values ${tuples.join(", ")}`, vals);
    }
  }
}

const mirrorVersion = async (c: Client) => Number((await c.query<{ version: string }>("select version from mkt_mirror where id = 1")).rows[0]?.version ?? -1);
const markSynced = (c: Client, version: number) =>
  c.query("insert into mkt_mirror (id, version, synced_at) values (1, $1, now()) on conflict (id) do update set version = excluded.version, synced_at = now(), error = null, error_at = null", [version]);

export const mirrorEnabled = (env: NodeJS.ProcessEnv = process.env) => env.MIRROR_WRITES !== "off";

/**
 * Called inside `changeState`, after the change and before commit. `before` is the document as it was stored
 * (version `version - 1`), `after` the document being saved as `version`. If the mirror was in step with `before`
 * only the difference is written; otherwise the whole mirror is compared with `after` and brought in step.
 * Never throws: a failure is recorded and the marketplace change goes ahead.
 */
export async function mirrorChange(c: Client, before: Raw, after: Raw, version: number): Promise<{ ok: boolean; rebuilt: boolean; error?: string }> {
  if (!mirrorEnabled()) return { ok: true, rebuilt: false };
  await c.query("savepoint mirror");
  try {
    const inStep = (await mirrorVersion(c)) === version - 1;
    const changes = diff(inStep ? project(before) : await readMirror(c), project(after));
    await apply(c, changes, version, inStep ? "change" : "catch-up");
    await markSynced(c, version);
    await c.query("release savepoint mirror");
    return { ok: true, rebuilt: !inStep };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error("[mirror] write failed; the marketplace change still goes ahead", e);
    await c.query("rollback to savepoint mirror");
    // Record the failure, without letting a failure to record it (e.g. a missing table) undo the real change.
    await c.query("savepoint mirror_error");
    await c.query("insert into mkt_mirror (id, version, error, error_at) values (1, -1, $1, now()) on conflict (id) do update set error = $1, error_at = now()", [error.slice(0, 500)])
      .then(() => c.query("release savepoint mirror_error"))
      .catch(() => c.query("rollback to savepoint mirror_error"));
    return { ok: false, rebuilt: false, error };
  }
}

export interface MirrorReport {
  ok: boolean; documentVersion: number; mirrorVersion: number; caughtUp: boolean; repaired: boolean;
  records: number; differences: { table: string; id: string; problem: "missing" | "different" | "extra" }[]; differenceCount: number;
}

/**
 * Compare the whole mirror with the document. The caller holds the `app_state` row lock (see db.ts), so nothing
 * changes underneath. If the mirror is merely behind (an earlier write failed, or the document was just created),
 * or `repair` is asked for, it is brought in step first; differences at the same version are reported, not
 * hidden, because they would point at a bug. The result is stored in `mkt_mirror` for the admin console.
 */
export async function checkMirror(c: Client, doc: Raw, version: number, { repair = false } = {}): Promise<MirrorReport> {
  const was = await mirrorVersion(c);
  const caughtUp = was !== version;
  if (caughtUp || repair) {
    await apply(c, diff(await readMirror(c), project(doc)), version, repair && !caughtUp ? "repair" : "catch-up");
    await markSynced(c, version);
  }
  const want = project(doc);
  const changes = diff(await readMirror(c), want);
  const differences = changes.flatMap((d) => [
    ...d.inserts.map((r) => ({ table: d.table, id: r.id, problem: "missing" as const })),
    ...d.updates.map((r) => ({ table: d.table, id: r.id, problem: "different" as const })),
    ...d.deletes.map((id) => ({ table: d.table, id, problem: "extra" as const })),
  ]);
  const report: MirrorReport = {
    ok: differences.length === 0, documentVersion: version, mirrorVersion: was, caughtUp, repaired: repair,
    records: [...want.values()].reduce((a, m) => a + m.size, 0), differences: differences.slice(0, 50), differenceCount: differences.length,
  };
  await c.query("insert into mkt_mirror (id, version, checked_at, check_ok, check_detail) values (1, $1, now(), $2, $3) on conflict (id) do update set checked_at = now(), check_ok = $2, check_detail = $3",
    [await mirrorVersion(c), report.ok, JSON.stringify(report)]);
  if (!report.ok) console.error(`[mirror] check found ${report.differenceCount} differences`, report.differences.slice(0, 10));
  return report;
}

export interface MirrorStatus {
  enabled: boolean; documentVersion: number | null; mirrorVersion: number | null; syncedAt: string | null;
  error: string | null; errorAt: string | null; checkedAt: string | null; checkOk: boolean | null; lastCheck: MirrorReport | null;
  counts: Record<string, number>; historyRows: number;
}

/** The mirror's state for the admin console (read only). */
export async function mirrorStatus(c: Client): Promise<MirrorStatus> {
  const m = (await c.query("select * from mkt_mirror where id = 1")).rows[0] ?? {};
  const doc = (await c.query<{ version: string }>("select version from app_state where id = 1")).rows[0];
  const counts: Record<string, number> = {};
  for (const t of MIRROR_TABLES) counts[t] = Number((await c.query<{ n: string }>(`select count(*) as n from ${t}`)).rows[0].n);
  const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : typeof v === "string" ? v : null);
  return {
    enabled: mirrorEnabled(), documentVersion: doc ? Number(doc.version) : null, mirrorVersion: m.version == null ? null : Number(m.version),
    syncedAt: iso(m.synced_at), error: m.error ?? null, errorAt: iso(m.error_at), checkedAt: iso(m.checked_at), checkOk: m.check_ok ?? null,
    lastCheck: (m.check_detail as MirrorReport | null) ?? null, counts,
    historyRows: Number((await c.query<{ n: string }>("select count(*) as n from mkt_history")).rows[0].n),
  };
}
