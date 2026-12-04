// Lists every English string the code sends through t("…") or msg("…") and checks each language has it.
//   node scripts/i18n-check.mjs                 summary for all languages
//   node scripts/i18n-check.mjs src/pages/x.tsx only keys used in these files (prints the missing ones)
//   node scripts/i18n-check.mjs --json          machine-readable { keys, missing: { ar: [...] } }
// The same rules run in tests/i18n.test.ts, so `pnpm test` fails when a translation is missing.
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const LANGS = ["ar", "tr", "pt"];

/** String literal keys of t(...) and msg(...) calls. Template literals only when they have no ${}. */
export function extractKeys(source) {
  const keys = new Set();
  // t("…"), msg("…"); for plurals t("one", { count }, "other") the key is the first string.
  const call = /(?<![\w.])(t|msg|tj)\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\$]|\\.)*`)/g;
  const unq = (lit) => {
    const q = lit[0];
    const body = lit.slice(1, -1);
    if (q === "`") return body.replace(/\\`/g, "`").replace(/\\\\/g, "\\");
    return JSON.parse(q === '"' ? lit : `"${body.replace(/\\'/g, "'").replace(/"/g, '\\"')}"`);
  };
  for (const m of source.matchAll(call)) keys.add(unq(m[2]));
  return keys;
}

export function sourceFiles(dir = path.join(root, "src")) {
  const out = [];
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) { if (f !== "i18n") out.push(...sourceFiles(p)); }
    else if (/\.(tsx?|mjs)$/.test(f)) out.push(p);
  }
  return out;
}

/** Loads src/i18n/locales/<lang>/index.ts with the esbuild that comes with Vite. */
export async function loadDicts() {
  const esbuild = createRequire(createRequire(import.meta.url).resolve("vite"))("esbuild");
  const dicts = {};
  for (const l of LANGS) {
    const r = await esbuild.build({ entryPoints: [path.join(root, "src/i18n/locales", l, "index.ts")], bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent" });
    const code = r.outputFiles[0].text;
    const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    dicts[l] = mod.default;
  }
  return dicts;
}

const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

export function check(keys, dicts) {
  const missing = {}, badVars = {};
  for (const l of LANGS) {
    missing[l] = []; badVars[l] = [];
    for (const k of keys) {
      const v = dicts[l][k];
      if (v === undefined || v === "") { missing[l].push(k); continue; }
      const forms = typeof v === "string" ? [v] : Object.values(v);
      const want = placeholders(k);
      for (const f of forms) {
        // A plural form may drop {count} (e.g. Arabic "one"/"two" forms say the number in words).
        const got = placeholders(f).split(",").filter(Boolean);
        const need = want.split(",").filter(Boolean);
        if (got.some((g) => !need.includes(g)) || need.filter((n) => n !== "count").some((n) => !got.includes(n))) { badVars[l].push(k); break; }
      }
    }
  }
  return { missing, badVars };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const files = args.filter((a) => !a.startsWith("--"));
  const list = files.length ? files.map((f) => path.resolve(f)) : sourceFiles();
  const keys = new Set();
  for (const f of list) for (const k of extractKeys(readFileSync(f, "utf8"))) keys.add(k);
  const dicts = await loadDicts();
  const { missing, badVars } = check(keys, dicts);
  if (json) { console.log(JSON.stringify({ keys: [...keys], missing, badVars }, null, 1)); process.exit(0); }
  console.log(`${keys.size} strings in ${list.length} files`);
  for (const l of LANGS) {
    console.log(`${l}: ${missing[l].length} missing, ${badVars[l].length} with wrong {placeholders}`);
    if (files.length) for (const k of missing[l]) console.log(`  - ${JSON.stringify(k)}`);
    for (const k of badVars[l]) console.log(`  ! ${JSON.stringify(k)}`);
  }
  process.exit(LANGS.some((l) => missing[l].length || badVars[l].length) ? 1 : 0);
}
