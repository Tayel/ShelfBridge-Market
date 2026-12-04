/**
 * InRaf's light translation layer (no React here, so the server, lib code and tests can use it too).
 *
 * The English text is the key: `t("Sign in")`. Each other language has a dictionary from that English
 * text to its own (src/i18n/locales/<lang>/*.ts). A missing entry falls back to the English, so nothing
 * ever renders blank. Placeholders use braces: `t("Hi {name}", { name })`.
 *
 * Plurals: `t("{count} shelf", { count }, "{count} shelves")`. The dictionary value for the key
 * "{count} shelf" may be a string or an object of Intl plural categories ({ one, two, few, many, other, zero }).
 *
 * Messages that arrive as finished English sentences (errors from the store rules, server replies,
 * stored notifications) go through `tm(text)`: exact match first, then any dictionary key with
 * placeholders that matches the whole sentence (so "Store is already approved." finds
 * "Store is already {0}.").
 */

export const LOCALES = ["en", "ar", "tr", "pt"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** Shown in the switcher in each language's own words. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", ar: "مصري", tr: "Türkçe", pt: "Português" };
/** Longer label for the switcher list. */
export const LOCALE_LABELS: Record<Locale, string> = { en: "English", ar: "العربية (مصري)", tr: "Türkçe", pt: "Português (Portugal)" };
/** BCP 47 tag for <html lang> and Intl. Arabic keeps Latin digits so amounts read the same everywhere. */
export const LOCALE_TAG: Record<Locale, string> = { en: "en", ar: "ar-EG", tr: "tr-TR", pt: "pt-PT" };
export const INTL_TAG: Record<Locale, string> = { en: "en-GB", ar: "ar-EG-u-nu-latn", tr: "tr-TR", pt: "pt-PT" };
export const isRtl = (l: Locale) => l === "ar";

export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
export type Dict = Record<string, string | PluralForms>;
export type Vars = Record<string, string | number | undefined | null>;

export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);

let current: Locale = DEFAULT_LOCALE;
const dicts: Partial<Record<Locale, Dict>> = {};
const patterns: Partial<Record<Locale, { re: RegExp; names: string[]; key: string }[]>> = {};
const listeners = new Set<() => void>();

export const getLocale = () => current;
export const intlTag = (l: Locale = current) => INTL_TAG[l];

export function setLocaleNow(l: Locale) {
  if (l === current) return;
  current = l;
  for (const f of listeners) f();
}
export function subscribeLocale(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }

/** Register (or add to) a language's dictionary. Later entries win. */
export function addDict(l: Locale, d: Dict) {
  dicts[l] = { ...(dicts[l] ?? {}), ...d };
  delete patterns[l];
  delete values[l];
}
export const hasDict = (l: Locale) => l === "en" || !!dicts[l];
export const dictOf = (l: Locale): Dict => dicts[l] ?? {};

/** Strings a page asked for that the current language doesn't have (dev check; see window.__i18nMissing). */
export const missing = new Map<string, Set<string>>();
function noteMissing(l: Locale, key: string) {
  if (l === "en" || !/[A-Za-z]/.test(key)) return;
  let s = missing.get(l);
  if (!s) missing.set(l, (s = new Set()));
  if (!s.has(key)) {
    s.add(key);
    if (typeof window !== "undefined" && (import.meta as { env?: { DEV?: boolean } }).env?.DEV) console.warn(`[i18n:${l}] missing: ${JSON.stringify(key)}`);
  }
}

function fill(s: string, vars?: Vars) {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
}

const pluralRules = new Map<string, Intl.PluralRules>();
function pluralOf(l: Locale, n: number): Intl.LDMLPluralRule {
  let r = pluralRules.get(l);
  if (!r) pluralRules.set(l, (r = new Intl.PluralRules(LOCALE_TAG[l])));
  return r.select(n);
}

/** Translate into a given language. */
export function translate(l: Locale, key: string, vars?: Vars, pluralKey?: string): string {
  const count = typeof vars?.count === "number" ? vars.count : undefined;
  if (l === "en") return fill(pluralKey && count !== undefined && count !== 1 ? pluralKey : key, vars);
  const v = dicts[l]?.[key];
  if (v === undefined) {
    noteMissing(l, key);
    return fill(pluralKey && count !== undefined && count !== 1 ? pluralKey : key, vars);
  }
  if (typeof v === "string") return fill(v, vars);
  const form = count === undefined ? "other" : (count === 0 && v.zero !== undefined ? "zero" : pluralOf(l, count));
  return fill(v[form] ?? v.other, vars);
}

/** Translate into the current language. */
export function t(key: string, vars?: Vars, pluralKey?: string): string {
  return translate(current, key, vars, pluralKey);
}

/** Marks an English string for translation without translating it yet (for constants read at render time with t()). */
export const msg = <T extends string>(s: T): T => s;

function compiled(l: Locale) {
  let p = patterns[l];
  if (p) return p;
  p = [];
  for (const key of Object.keys(dicts[l] ?? {})) {
    if (!/\{\w+\}/.test(key)) continue;
    const names: string[] = [];
    const src = key.split(/(\{\w+\})/).map((part) => {
      const m = /^\{(\w+)\}$/.exec(part);
      if (m) { names.push(m[1]); return "([\\s\\S]+?)"; }
      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }).join("");
    p.push({ re: new RegExp(`^${src}$`), names, key });
  }
  // Longer (more specific) templates first.
  p.sort((a, b) => b.key.length - a.key.length);
  return (patterns[l] = p);
}

/** Translate a finished English sentence (error, server reply, stored notification). Unknown text comes back unchanged. */
export function translateMessage(l: Locale, text: string | null | undefined): string {
  if (!text) return text ?? "";
  if (l === "en") return text;
  const d = dicts[l];
  if (!d) return text;
  const direct = d[text];
  if (typeof direct === "string") return direct;
  if (direct) return direct.other;
  // A sentence made of several known sentences ("Done. Check your email.").
  for (const { re, names, key } of compiled(l)) {
    const m = re.exec(text);
    if (!m) continue;
    const vars: Vars = {};
    names.forEach((n, i) => { const raw = m[i + 1]; vars[n] = translateFragment(l, raw); });
    const num = Number(vars.count ?? NaN);
    return translate(l, key, Number.isFinite(num) ? { ...vars, count: num } : vars);
  }
  const parts = text.split(/(?<=[.!?])\s+/);
  if (parts.length > 1) {
    const out = parts.map((p) => translateMessage(l, p));
    if (out.some((o, i) => o !== parts[i])) return out.join(" ");
  }
  // Already in this language (a caller translated it first): not missing.
  if (!knownValues(l).has(text)) noteMissing(l, text);
  return text;
}
const values: Partial<Record<Locale, Set<string>>> = {};
function knownValues(l: Locale) {
  return (values[l] ??= new Set(Object.values(dicts[l] ?? {}).flatMap((v) => (typeof v === "string" ? [v] : Object.values(v) as string[]))));
}
/** A value captured from a sentence: translate it if it's a known word ("approved"), else keep it (a shop name). */
function translateFragment(l: Locale, raw: string): string {
  const d = dicts[l]?.[raw];
  if (typeof d === "string") return d;
  // Dates written into stored English sentences ("11 December 2026").
  const date = /^(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})$/.exec(raw);
  if (date) {
    const when = new Date(Date.UTC(+date[3], MONTHS.indexOf(date[2]), +date[1], 12));
    return when.toLocaleDateString(INTL_TAG[l], { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  }
  // A labelled piece with its own template ("Rent month 2 (v1)"), matched without the sentence splitting.
  for (const { re, names, key } of compiled(l)) {
    const m = re.exec(raw);
    if (!m) continue;
    const vars: Vars = {};
    names.forEach((n, i) => { vars[n] = m[i + 1]; });
    return translate(l, key, vars);
  }
  return raw;
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const tm = (text: string | null | undefined) => translateMessage(current, text);

/** Dates and numbers in the current language. */
export const fmtNumber = (n: number, opts?: Intl.NumberFormatOptions) => n.toLocaleString(intlTag(), opts);
