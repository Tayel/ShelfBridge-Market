/** Languages: every string the code translates exists in Arabic, Turkish and Portuguese, with the same placeholders. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { type Dict, addDict, translate, translateMessage } from "@/i18n/core";
import ar from "@/i18n/locales/ar";
import tr from "@/i18n/locales/tr";
import pt from "@/i18n/locales/pt";

const DICTS = { ar: ar as Dict, tr: tr as Dict, pt: pt as Dict };
const SRC = path.join(process.cwd(), "src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) return f === "i18n" ? [] : files(p);
    return /\.tsx?$/.test(f) ? [p] : [];
  });
}

/** Same rule as scripts/i18n-check.mjs: string literals passed to t(), msg() and tj(). */
function keysIn(source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(/(?<![\w.])(?:t|msg|tj)\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\$]|\\.)*`)/g)) {
    const lit = m[1];
    const body = lit.slice(1, -1);
    out.push(lit[0] === '"' ? JSON.parse(lit) : lit[0] === "`" ? body : JSON.parse(`"${body.replace(/\\'/g, "'").replace(/"/g, '\\"')}"`));
  }
  return out;
}

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);

test("every translated string exists in every language", () => {
  const keys = new Set(files(SRC).flatMap((f) => keysIn(readFileSync(f, "utf8"))));
  assert.ok(keys.size > 50, "the code uses t()");
  for (const [lang, d] of Object.entries(DICTS)) {
    const missing = [...keys].filter((k) => d[k] === undefined || d[k] === "");
    assert.deepEqual(missing.slice(0, 20), [], `${lang} is missing ${missing.length} strings`);
  }
});

test("translations keep the same placeholders", () => {
  for (const [lang, d] of Object.entries(DICTS)) {
    for (const [key, value] of Object.entries(d)) {
      const want = vars(key).filter((v) => v !== "count");
      for (const form of typeof value === "string" ? [value] : Object.values(value)) {
        const got = vars(form ?? "");
        assert.ok(want.every((v) => got.includes(v)) && got.every((v) => vars(key).includes(v)), `${lang}: ${JSON.stringify(key)} → ${JSON.stringify(form)}`);
      }
    }
  }
});

test("translate, plurals and finished sentences", () => {
  addDict("ar", { "{count} shelf": { one: "رف واحد", two: "رفين", few: "{count} رفوف", other: "{count} رف" }, "Store is already {status}.": "المحل {status} أصلاً.", "approved": "متوافق عليه" });
  assert.equal(translate("en", "{count} shelf", { count: 3 }, "{count} shelves"), "3 shelves");
  assert.equal(translate("en", "{count} shelf", { count: 1 }, "{count} shelves"), "1 shelf");
  assert.equal(translate("ar", "{count} shelf", { count: 2 }, "{count} shelves"), "رفين");
  assert.equal(translate("ar", "{count} shelf", { count: 5 }, "{count} shelves"), "5 رفوف");
  assert.equal(translate("ar", "Not in any dictionary {x}", { x: 1 }), "Not in any dictionary 1");
  assert.equal(translateMessage("ar", "Store is already approved."), "المحل متوافق عليه أصلاً.");
  assert.equal(translateMessage("ar", "Something nobody wrote."), "Something nobody wrote.");
  assert.equal(translateMessage("en", "Store is already approved."), "Store is already approved.");
});
