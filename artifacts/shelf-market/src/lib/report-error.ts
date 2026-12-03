/**
 * Sends crashes in the visitor's browser to the server (POST /api/client-errors → Admin → Errors, and an email to
 * the team the first time). Only on the live site. Sends the error message, the code location and the page path,
 * never the query string, form contents or anything typed. At most 5 reports per page load, each kind once.
 */
const LIVE = import.meta.env.VITE_BACKEND === "api";
const base = import.meta.env.BASE_URL.replace(/\/$/, "");
const sent = new Set<string>();
const MAX_PER_PAGE = 5;

export function reportError(error: unknown, extra?: string) {
  if (!LIVE || typeof window === "undefined") return;
  try {
    const e = error instanceof Error ? error : new Error(typeof error === "string" ? error : "Non-error value thrown");
    const message = (e.message || e.name || "Unknown error").slice(0, 500);
    // Errors from browser extensions and cross-origin scripts carry no useful detail.
    if (message === "Script error." || /^ResizeObserver loop/.test(message)) return;
    const key = `${message}|${(e.stack ?? "").split("\n")[1] ?? ""}`;
    if (sent.has(key) || sent.size >= MAX_PER_PAGE) return;
    sent.add(key);
    const body = JSON.stringify({
      message,
      stack: [e.stack ?? "", extra ?? ""].filter(Boolean).join("\n").slice(0, 4000),
      path: window.location.pathname,
    });
    void fetch(`${base}/api/client-errors`, {
      method: "POST", credentials: "same-origin", keepalive: true,
      headers: { "Content-Type": "application/json" }, body,
    }).catch(() => {});
  } catch {
    // Reporting must never cause a second error.
  }
}

/** Catch errors nothing else caught: uncaught exceptions and rejected promises. */
export function installErrorReporting() {
  if (!LIVE || typeof window === "undefined") return;
  window.addEventListener("error", (ev) => reportError(ev.error ?? ev.message));
  window.addEventListener("unhandledrejection", (ev) => reportError(ev.reason));
}
