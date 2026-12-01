/**
 * Load a backup into another database and check it matches: the "restore drill" that proves backups work.
 *
 *   TARGET_DATABASE_URL=… pnpm db:restore backups/inraf-….json.gz
 *
 * Safety: the target must be empty (no marketplace, no accounts), and it may not be the database the backup
 * came from. Restoring over production is deliberately not supported by this tool; for that, use the database
 * provider's point-in-time restore. The tables are created exactly as the app creates them.
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { SCHEMA } from "../db";
import { COMPLIANCE_SCHEMA } from "../compliance";
import { identityOf } from "./shared";

const file = process.argv[2];
const url = process.env.TARGET_DATABASE_URL ?? "";
if (!file || !url) { console.error("Usage: TARGET_DATABASE_URL=… pnpm db:restore <backup.json.gz>"); process.exit(2); }

type Backup = { format: string; takenAt: string; source: string; tables: Record<string, { columns: string[]; rows: unknown[][] }> };
const b = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) as Backup;
if (b.format !== "inraf-backup/v1") { console.error(`Unknown backup format "${b.format}".`); process.exit(2); }
if (identityOf(url) === b.source) { console.error("Refusing: the target is the same database this backup came from."); process.exit(2); }

const ORDER = ["users", "login_tokens", "sessions", "saved_shops", "app_state", "action_log", "data_requests", "account_freezes"];
const tables = [...ORDER.filter((t) => b.tables[t]), ...Object.keys(b.tables).filter((t) => !ORDER.includes(t)).sort()];
const quote = (n: string) => `"${n.replace(/"/g, "")}"`;
const cell = (v: unknown) => (v !== null && typeof v === "object" && !(v instanceof Date) ? JSON.stringify(v) : v);

const c = new pg.Client({ connectionString: url });
await c.connect();
const has = async (t: string) => (await c.query("select to_regclass($1) as r", [`public.${t}`])).rows[0].r !== null;
const count = async (t: string) => Number((await c.query(`select count(*) as n from ${quote(t)}`)).rows[0].n);
try {
  for (const t of ["app_state", "users"]) {
    if ((await has(t)) && (await count(t)) > 0) { console.error(`Refusing: the target already has data in ${t}. Restore into an empty database.`); process.exit(2); }
  }
  await c.query("begin");
  await c.query(SCHEMA);
  await c.query(COMPLIANCE_SCHEMA);
  for (const t of tables) {
    const { columns, rows } = b.tables[t];
    if (!(await has(t))) { console.warn(`  skipping ${t}: the app doesn't create this table`); continue; }
    for (let i = 0; i < rows.length; i += 200) {
      const vals: unknown[] = [];
      const tuples = rows.slice(i, i + 200).map((r) => `(${r.map((v) => { vals.push(cell(v)); return `$${vals.length}`; }).join(", ")})`);
      await c.query(`insert into ${quote(t)} (${columns.map(quote).join(", ")}) values ${tuples.join(", ")}`, vals);
    }
    // Keep auto-numbered ids moving on from the restored rows.
    if (columns.includes("id")) {
      const seq = (await c.query<{ s: string | null }>("select pg_get_serial_sequence($1, 'id') as s", [t])).rows[0].s;
      if (seq) await c.query(`select setval($1, greatest((select max(id) from ${quote(t)}), 1))`, [seq]);
    }
  }
  await c.query("commit");

  // Check: same row counts, and the marketplace document is identical.
  let ok = true;
  for (const t of tables) {
    if (!(await has(t))) continue;
    const n = await count(t), want = b.tables[t].rows.length;
    console.log(`  ${t.padEnd(18)} ${n}/${want} rows ${n === want ? "✓" : "✗"}`);
    ok &&= n === want;
  }
  if (b.tables.app_state?.rows.length) {
    const col = b.tables.app_state.columns.indexOf("data");
    const same = JSON.stringify((await c.query("select data from app_state where id = 1")).rows[0]?.data) === JSON.stringify(b.tables.app_state.rows[0][col]);
    console.log(`  marketplace document identical ${same ? "✓" : "✗"}`);
    ok &&= same;
  }
  console.log(ok ? `Restore check passed (backup taken ${b.takenAt}).` : "Restore check FAILED.");
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  await c.query("rollback").catch(() => {});
  throw e;
} finally {
  await c.end();
}
