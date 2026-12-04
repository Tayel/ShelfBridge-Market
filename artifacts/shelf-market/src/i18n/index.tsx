import { Fragment, type ReactNode, createElement, useSyncExternalStore } from "react";
import {
  DEFAULT_LOCALE, LOCALE_TAG, type Locale, type Vars, addDict, getLocale, hasDict, isLocale, isRtl, missing, setLocaleNow, subscribeLocale, t,
} from "./core";

export * from "./core";

const STORAGE_KEY = "inraf.lang";

const loaders: Record<Exclude<Locale, "en">, () => Promise<{ default: Record<string, unknown> }>> = {
  ar: () => import("./locales/ar"),
  tr: () => import("./locales/tr"),
  pt: () => import("./locales/pt"),
};

async function ensureDict(l: Locale) {
  if (hasDict(l)) return;
  const mod = await loaders[l as Exclude<Locale, "en">]();
  addDict(l, mod.default as never);
}

function applyToDocument(l: Locale) {
  const html = document.documentElement;
  html.lang = LOCALE_TAG[l];
  html.dir = isRtl(l) ? "rtl" : "ltr";
}

/** ?lang= in the address wins (and is remembered), then the stored choice, then English. */
function initialLocale(): Locale {
  try {
    const q = new URLSearchParams(window.location.search).get("lang");
    if (isLocale(q)) { localStorage.setItem(STORAGE_KEY, q); return q; }
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLocale(saved)) return saved;
  } catch { /* private mode: no storage */ }
  return DEFAULT_LOCALE;
}

/** Call once before the first render. */
export async function initI18n() {
  const l = initialLocale();
  try { await ensureDict(l); setLocaleNow(l); } catch { setLocaleNow(DEFAULT_LOCALE); }
  applyToDocument(getLocale());
  if (import.meta.env.DEV) (window as unknown as { __i18nMissing: typeof missing }).__i18nMissing = missing;
}

/** Switch language in place: the current page stays, the choice is remembered. */
export async function setLocale(l: Locale) {
  await ensureDict(l);
  try { localStorage.setItem(STORAGE_KEY, l); } catch { /* ignore */ }
  const url = new URL(window.location.href);
  if (url.searchParams.has("lang")) {
    url.searchParams.set("lang", l);
    window.history.replaceState(window.history.state, "", url);
  }
  applyToDocument(l);
  setLocaleNow(l);
}

export const useLocale = () => useSyncExternalStore(subscribeLocale, getLocale, getLocale);

/**
 * A sentence with links or bold words inside: the whole sentence is one translation, and the pieces go in by name.
 *   tj("Read the {terms} before you sign.", { terms: <Link href="/terms">{t("Terms")}</Link> })
 */
export function tj(key: string, parts: Record<string, ReactNode>, vars?: Vars): ReactNode {
  const text = t(key, vars);
  return text.split(/(\{\w+\})/).map((piece, i) => {
    const m = /^\{(\w+)\}$/.exec(piece);
    return createElement(Fragment, { key: i }, m && m[1] in parts ? parts[m[1]] : piece);
  });
}
