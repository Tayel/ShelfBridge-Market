// Runs the test suite with Node's built-in test runner. Each tests/*.test.ts is bundled with the esbuild that
// comes with Vite (same as server/build.mjs), so no extra test framework is installed.
//   pnpm test                 all tests (database tests skip unless TEST_DATABASE_URL is set)
//   pnpm test contracts       only files whose name contains "contracts"
import { createRequire } from "node:module";
import { readdirSync, rmSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const esbuild = createRequire(createRequire(import.meta.url).resolve("vite"))("esbuild");
const filter = process.argv[2] ?? "";
const files = readdirSync(path.join(root, "tests")).filter((f) => f.endsWith(".test.ts") && f.includes(filter)).sort();
if (!files.length) { console.error(`No test files match "${filter}".`); process.exit(1); }

const out = path.join(root, "node_modules", ".cache", "inraf-tests");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await esbuild.build({
  entryPoints: files.map((f) => path.join(root, "tests", f)),
  outdir: out,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  alias: { "@": path.join(root, "src") },
  packages: "external",
  logLevel: "warning",
});
const r = spawnSync(process.execPath, ["--test", "--test-reporter=spec", ...files.map((f) => path.join(out, f.replace(/\.ts$/, ".mjs")))], { stdio: "inherit", cwd: root, env: { ...process.env, TZ: "UTC" } });
process.exit(r.status ?? 1);
