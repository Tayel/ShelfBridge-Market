/**
 * Compare the table copy with the marketplace document from the command line (the same check that runs nightly).
 *
 *   DATABASE_URL=… pnpm db:mirror            check; a copy that is merely behind is brought up to date first
 *   DATABASE_URL=… pnpm db:mirror --repair   rebuild the copy from the document (the document is never changed)
 *
 * Creates the copy's tables if they don't exist yet. Exits 1 if differences remain.
 */
import { closePool, databaseUrl, runMirrorCheck } from "../db";

if (!databaseUrl()) { console.error("Set DATABASE_URL to the database to check."); process.exit(2); }
const repair = process.argv.includes("--repair");
try {
  const r = await runMirrorCheck({ repair });
  console.log(`document version ${r.documentVersion}, copy was at ${r.mirrorVersion}${r.caughtUp ? " (brought up to date)" : ""}${r.repaired ? " (rebuilt)" : ""}`);
  console.log(`${r.records} records compared: ${r.ok ? "all match ✓" : `${r.differenceCount} differ ✗`}`);
  for (const d of r.differences) console.log(`  ${d.table} ${d.id} ${d.problem}`);
  process.exitCode = r.ok ? 0 : 1;
} finally {
  await closePool();
}
