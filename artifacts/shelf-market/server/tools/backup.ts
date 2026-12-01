/**
 * Full backup of the InRaf database to one compressed JSON file: every table, every row, read inside a single
 * read-only snapshot so the copy is consistent. Nothing is written to the database.
 *
 *   DATABASE_URL=… pnpm db:backup            → backups/inraf-<database>-<time>.json.gz (+ .sha256)
 *
 * The file contains personal data (emails, names). Keep it private: backups/ is git-ignored. Never paste it
 * or the connection string anywhere. Works with any Postgres version (no pg_dump needed).
 */
import pg from "pg";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { identityOf } from "./shared";

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
if (!url) { console.error("Set DATABASE_URL to the database to back up."); process.exit(2); }

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("begin transaction isolation level repeatable read read only");
  const tables = (await client.query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name",
  )).rows.map((r) => r.table_name);
  const out: { format: string; takenAt: string; source: string; database: string; serverVersion: string; tables: Record<string, { columns: string[]; rows: unknown[][] }> } = {
    format: "inraf-backup/v1", takenAt: new Date().toISOString(), source: identityOf(url), database: new URL(url).pathname.slice(1),
    serverVersion: (await client.query<{ v: string }>("show server_version")).rows[0].v, tables: {},
  };
  for (const t of tables) {
    const r = await client.query({ text: `select * from "${t.replace(/"/g, "")}"`, rowMode: "array" });
    out.tables[t] = { columns: r.fields.map((f) => f.name), rows: r.rows as unknown[][] };
  }
  await client.query("commit");
  const gz = gzipSync(JSON.stringify(out));
  const dir = path.join(process.cwd(), "backups");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `inraf-${out.database}-${out.takenAt.replace(/[:.]/g, "-")}.json.gz`);
  writeFileSync(file, gz, { mode: 0o600 });
  const sum = createHash("sha256").update(gz).digest("hex");
  writeFileSync(`${file}.sha256`, `${sum}  ${path.basename(file)}\n`);
  console.log(`Backup written: ${path.relative(process.cwd(), file)} (${(gz.length / 1024).toFixed(0)} KB, sha256 ${sum.slice(0, 12)}…)`);
  for (const t of tables) console.log(`  ${t.padEnd(18)} ${out.tables[t].rows.length} rows`);
} finally {
  await client.end();
}
