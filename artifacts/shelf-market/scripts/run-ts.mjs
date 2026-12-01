// Run one TypeScript tool (server/tools/*.ts) with the esbuild that comes with Vite. Arguments are passed on.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const esbuild = createRequire(createRequire(import.meta.url).resolve("vite"))("esbuild");
const [entry, ...rest] = process.argv.slice(2);
const out = path.join(root, "node_modules", ".cache", "inraf-tools", path.basename(entry).replace(/\.ts$/, ".mjs"));
mkdirSync(path.dirname(out), { recursive: true });
await esbuild.build({ entryPoints: [path.resolve(root, entry)], outfile: out, bundle: true, platform: "node", format: "esm", target: "node20", alias: { "@": path.join(root, "src") }, packages: "external", logLevel: "warning" });
const r = spawnSync(process.execPath, [out, ...rest], { stdio: "inherit", cwd: root });
process.exit(r.status ?? 1);
