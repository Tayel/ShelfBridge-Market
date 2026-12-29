/**
 * The InRaf API. Runs as one Vercel function in production (api/handler.js) and inside the Vite dev server
 * locally (vite.config.ts), so both use exactly the same code.
 *
 *   GET  /api/health                  database reachable?
 *   GET  /api/me                      the signed-in account, or null
 *   POST /api/auth/request            { email, name?, next? } → emails a sign-in link
 *   GET  /api/auth/verify?token=…     opens a sign-in link, sets the session cookie, redirects
 *   POST /api/auth/logout
 *   POST /api/me/name                 { name }
 *   GET  /api/state                   the marketplace as this person may see it
 *   POST /api/actions/:name           { args: [...] } → applies one action, returns the new view
 *   POST /api/privacy/requests        { kind, name, email, details, confirm } → a data rights request (DSR-…)
 *   GET  /api/privacy/requests        the signed-in person's own data rights requests
 *   GET  /api/admin/data-requests     every data rights request (InRaf team)
 *   POST /api/admin/data-requests/:id { status?, note?, extend? }
 *   GET  /api/admin/accounts          accounts and freezes (InRaf team)
 *   POST /api/admin/freeze            { userId, on, reason } → silent MLRO freeze; nothing is sent to the account
 *   GET  /api/admin/mirror            the table copy of the marketplace: in step? last daily check (InRaf team)
 *   POST /api/admin/mirror            { repair? } → compare it with the document now (and rebuild it with repair)
 *   GET  /api/cron/mirror-check       the daily comparison (Vercel Cron, Authorization: Bearer $CRON_SECRET)
 *                                     Also creates the shop plan invoices that fell due (src/lib/billing.ts)
 *   GET  /api/billing                 can InRaf's own invoices be paid by card here? (server/stripe.ts)
 *   POST /api/billing/checkout        { invoice } → the address of a Stripe payment page for it
 *   POST /api/billing/confirm         { session } → records a finished card payment on return from Stripe
 *   POST /api/stripe/webhook          Stripe says a payment finished; checked with Stripe before anything changes
 *   POST /api/leads                   { side, name, email, business, area?, details?, heard?, consent } → join the launch
 *   GET  /api/admin/leads             people who asked to join (InRaf team; server/leads.ts)
 *   POST /api/admin/leads/:id         { status, note? } or { remove: true }
 *   GET  /api/messages                my conversations (switch `messaging`; server/messages.ts)
 *   GET  /api/messages/:id            one conversation (participants; the InRaf team, logged)
 *   POST /api/messages                { shopId | threadId, body, consent? } → send
 *   POST /api/messages/report         { messageId, reason }
 *   GET  /api/admin/messages          reported messages (InRaf team)
 *   POST /api/admin/messages/:id      mark a report reviewed
 *   GET  /api/requests/:id/pictures   a request's product pictures (its maker, its shop, the InRaf team; server/pictures.ts)
 *   POST /api/requests/:id/pictures   { pictures: [{ product, url }] } → the maker adds them
 *   POST /api/client-errors           { message, stack?, path? } → a crash in a visitor's browser (server/errors.ts)
 *   GET  /api/admin/errors            recorded errors, newest first (InRaf team)
 *   POST /api/admin/errors/:id        { resolved } → mark fixed (an email comes again if it returns)
 *   GET  /api/compliance/feed         the full compliance feed for the In-Raf FinCrime OS (server to server,
 *                                     Authorization: Bearer $COMPLIANCE_FEED_TOKEN)
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { buildComplianceFeed } from "../src/lib/feed";
import * as ops from "../src/lib/ops";
import { DemoError } from "../src/lib/ops";
import { billShopPlans } from "../src/lib/billing";
import { paidSession, settle, startCheckout, stripeReady, stripeTestMode } from "./stripe";
import { HttpError, changeState, databaseUrl, logAction, q, readMirrorStatus, readState, runMirrorCheck } from "./db";
import { type Me, appOrigin, currentUser, logout, requestLink, updateName, verifyLink, visitorId } from "./auth";
import { type Actor, applyAction, ensureHolder } from "./policy";
import { viewFor } from "./view";
import { getThread, listThreads, markReviewed, reportMessage, reportedMessages, sendMessage } from "./messages";
import { getPictures, savePictures } from "./pictures";
import { listLeads, purgeOldLeads, submitLead, updateLead, waitingLeads } from "./leads";
import { alertsOn, rememberLanguage, sendAlerts, sendDailyAlerts, setAlerts, stopByToken } from "./alerts";
import { addReminders, addTeamReminders } from "../src/lib/alerts";
import { listErrors, purgeOldErrors, recordBrowserError, recordError, setResolved } from "./errors";
import { ALLOWED_WHILE_FROZEN, NEUTRAL_REFUSAL, frozenUserIds, listAccounts, listDataRequests, myDataRequests, openDataRequests, setFreeze, submitDataRequest, updateDataRequest } from "./compliance";

type Req = IncomingMessage & { body?: unknown };

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

async function readBody(req: Req): Promise<Record<string, unknown>> {
  if (req.body !== undefined) return typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body as Record<string, unknown>) ?? {};
  const chunks: Buffer[] = []; let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > 3_500_000) throw new HttpError(413, "Request too large."); chunks.push(c as Buffer); }
  const text = Buffer.concat(chunks).toString("utf8");
  try { return text ? JSON.parse(text) : {}; } catch { throw new HttpError(400, "Invalid JSON."); }
}

/** Writes must come from our own pages: JSON only, and from our own origin when the browser says where it's from. */
function checkWrite(req: Req) {
  if (!String(req.headers["content-type"] ?? "").includes("application/json")) throw new HttpError(415, "Send JSON.");
  const origin = req.headers.origin;
  if (origin && origin !== appOrigin(req)) throw new HttpError(403, "Cross-site request blocked.");
}

async function savedOf(me: Me | null) {
  if (!me) return [];
  const r = await q<{ shop_id: string }>("select shop_id from saved_shops where user_id = $1 order by created_at", [me.id]);
  return r.rows.map((x) => x.shop_id);
}

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET` when that variable is set on the project. */
function checkCronKey(req: Req) {
  const want = process.env.CRON_SECRET ?? "";
  if (want.length < 16) throw new HttpError(503, "Scheduled checks aren't set up on this server (CRON_SECRET).");
  const got = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const h = (x: string) => createHash("sha256").update(x).digest();
  if (!got || !timingSafeEqual(h(got), h(want))) throw new HttpError(401, "Wrong or missing cron key.");
}

/** The FinCrime OS reads the whole marketplace with a shared key, never with a browser session. */
function checkFeedKey(req: Req) {
  const want = process.env.COMPLIANCE_FEED_TOKEN ?? "";
  if (want.length < 24) throw new HttpError(503, "The compliance feed isn't set up on this server (COMPLIANCE_FEED_TOKEN).");
  const got = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const h = (x: string) => createHash("sha256").update(x).digest();
  if (!got || !timingSafeEqual(h(got), h(want))) throw new HttpError(401, "Wrong or missing compliance feed key.");
}

const meJson = (me: Me | null) => (me ? { id: me.id, email: me.email, name: me.name, isAdmin: me.isAdmin, holderId: me.holderId } : null);

export default async function handler(req: Req, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://x");
  const path = (url.searchParams.get("route") ? `/api/${url.searchParams.get("route")}` : url.pathname).replace(/\/+$/, "");
  const method = req.method ?? "GET";
  try {
    if (path === "/api/health") {
      if (!databaseUrl()) return send(res, 200, { ok: true, database: false });
      await q("select 1");
      return send(res, 200, { ok: true, database: true });
    }
    if (path === "/api/compliance/feed" && method === "GET") {
      checkFeedKey(req);
      return send(res, 200, buildComplianceFeed(await readState(), { live: true }));
    }
    if (path === "/api/cron/mirror-check" && method === "GET") {
      checkCronKey(req);
      const none = (e: unknown) => { console.error("[cron] waiting counts", e); return { count: 0, last: "" }; };
      const [leads, requests] = await Promise.all([waitingLeads().catch(none), openDataRequests().catch(none)]);
      const { result: billed, state } = await changeState((s) => { const n = billShopPlans(s); addReminders(s); addTeamReminders(s, { leads, requests }); return n; });
      const emailed = await sendDailyAlerts(state, () => appOrigin(req));
      const report = await runMirrorCheck();
      if (!report.ok) await recordError({ source: "check", message: "Nightly check: the table copy differs from the marketplace", detail: JSON.stringify(report).slice(0, 3000), path: "/api/cron/mirror-check" });
      await purgeOldErrors();
      await purgeOldLeads();
      return send(res, 200, { ok: report.ok, report, billed, emailed });
    }
    if (path === "/api/auth/verify" && method === "GET") {
      const r = await verifyLink(req, res, url.searchParams.get("token") ?? "");
      res.statusCode = 302;
      res.setHeader("Location", r.ok ? r.next : "/signin?expired=1");
      return res.end();
    }

    if (path === "/api/client-errors" && method === "POST") { checkWrite(req); return send(res, 200, await recordBrowserError(await readBody(req))); }

    if (path === "/api/leads" && method === "POST") { checkWrite(req); return send(res, 200, await submitLead(req, await readBody(req))); }

    if (path === "/api/stripe/webhook" && method === "POST") {
      checkWrite(req);
      const ev = await readBody(req) as { type?: string; data?: { object?: { id?: string } } };
      if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") {
        const paid = await paidSession(String(ev.data?.object?.id ?? ""));
        if (paid) await changeState((s) => settle(s, paid));
      }
      return send(res, 200, { received: true });
    }

    // The one-click "unsubscribe" of mail apps posts a form from their own servers: the secret in the address is the proof.
    if (path === "/api/alerts/stop" && method === "POST") { await stopByToken(url.searchParams.get("token") ?? ""); return send(res, 200, { ok: true }); }

    const principalVisitor = visitorId(req, res);
    const me = await currentUser(req);
    const actor: Actor = { me, principal: me ? `u:${me.id}` : `v:${principalVisitor}` };
    const isAdmin = () => { if (!me) throw new HttpError(401, "Sign in to continue.", "auth"); if (!me.isAdmin) throw new HttpError(403, "Only the InRaf team can do that."); return me; };

    // ---------- data rights and MLRO freezes (kept outside the shared marketplace data) ----------
    if (path === "/api/privacy/requests" && method === "POST") { checkWrite(req); return send(res, 200, await submitDataRequest(req, me, await readBody(req))); }
    if (path === "/api/privacy/requests" && method === "GET") return send(res, 200, { ok: true, requests: me ? await myDataRequests(me) : [] });
    if (path === "/api/admin/data-requests" && method === "GET") { isAdmin(); return send(res, 200, { ok: true, requests: await listDataRequests() }); }
    const dr = path.match(/^\/api\/admin\/data-requests\/(\d+)$/);
    if (dr && method === "POST") { checkWrite(req); const m = isAdmin(); return send(res, 200, { ok: true, request: await updateDataRequest(m, dr[1], await readBody(req)) }); }
    if (path === "/api/admin/accounts" && method === "GET") { isAdmin(); return send(res, 200, { ok: true, accounts: await listAccounts() }); }
    // ---------- messages between makers and shops (own tables; server/messages.ts) ----------
    if (path === "/api/messages" && method === "GET") return send(res, 200, { ok: true, ...(await listThreads(await readState(), me)) });
    if (path === "/api/messages" && method === "POST") { checkWrite(req); return send(res, 200, await sendMessage(await readState(), me, await readBody(req), await frozenUserIds())); }
    if (path === "/api/messages/report" && method === "POST") { checkWrite(req); return send(res, 200, await reportMessage(await readState(), me, await readBody(req))); }
    const th = path.match(/^\/api\/messages\/([A-Za-z0-9-]{1,40})$/);
    if (th && method === "GET") return send(res, 200, { ok: true, ...(await getThread(await readState(), me, th[1])) });
    if (path === "/api/admin/messages" && method === "GET") { isAdmin(); return send(res, 200, { ok: true, reports: await reportedMessages(await readState()) }); }
    const rv = path.match(/^\/api\/admin\/messages\/(\d+)$/);
    if (rv && method === "POST") { checkWrite(req); await markReviewed(isAdmin(), rv[1]); return send(res, 200, { ok: true }); }

    const rp = path.match(/^\/api\/requests\/([A-Za-z0-9-]{1,60})\/pictures$/);
    if (rp && method === "GET") return send(res, 200, await getPictures(await readState(), me, rp[1]));
    if (rp && method === "POST") {
      checkWrite(req);
      if (me && (await frozenUserIds()).has(me.id)) return send(res, 200, { ok: false, error: NEUTRAL_REFUSAL });
      return send(res, 200, await savePictures(await readState(), me, rp[1], await readBody(req)));
    }

    if (path === "/api/admin/leads" && method === "GET") { isAdmin(); return send(res, 200, { ok: true, leads: await listLeads() }); }
    const ld = path.match(/^\/api\/admin\/leads\/(\d+)$/);
    if (ld && method === "POST") { checkWrite(req); const a = isAdmin(); await updateLead(ld[1], await readBody(req), a.email); await logAction(a.email, "updateLead", true); return send(res, 200, { ok: true, leads: await listLeads() }); }

    if (path === "/api/admin/errors" && method === "GET") { isAdmin(); return send(res, 200, { ok: true, errors: await listErrors() }); }
    const er = path.match(/^\/api\/admin\/errors\/(\d+)$/);
    if (er && method === "POST") { checkWrite(req); const a = isAdmin(); await setResolved(er[1], a.email, (await readBody(req)).resolved === true); return send(res, 200, { ok: true, errors: await listErrors() }); }

    if (path === "/api/admin/mirror" && method === "GET") { isAdmin(); return send(res, 200, { ok: true, status: await readMirrorStatus() }); }
    if (path === "/api/admin/mirror" && method === "POST") {
      checkWrite(req);
      const m = isAdmin();
      const repair = (await readBody(req)).repair === true;
      const report = await runMirrorCheck({ repair });
      await logAction(m.email, repair ? "mirrorRepair" : "mirrorCheck", true);
      return send(res, 200, { ok: true, report, status: await readMirrorStatus() });
    }
    if (path === "/api/admin/freeze" && method === "POST") {
      checkWrite(req);
      const m = isAdmin();
      const b = await readBody(req);
      const on = b.on === true;
      const r = await setFreeze(m, String(b.userId ?? ""), on, String(b.reason ?? ""));
      // Recorded in the audit log (only the InRaf team sees it). No notice to anyone.
      await changeState((s) => { ops.audit(s, `Platform admin · ${m.email}`, on ? "account.frozen" : "account.unfrozen", r.email, r.reason); });
      await logAction(m.email, on ? "freezeAccount" : "unfreezeAccount", true);
      return send(res, 200, { ok: true });
    }

    // ---------- paying InRaf's own invoices by card ----------
    if (path === "/api/billing" && method === "GET") return send(res, 200, { ok: true, card: stripeReady(), test: stripeTestMode() });
    if (path === "/api/billing/checkout" && method === "POST") {
      checkWrite(req);
      if (!me) throw new HttpError(401, "Sign in to continue.", "auth");
      return send(res, 200, { ok: true, url: await startCheckout(await readState(), String((await readBody(req)).invoice ?? ""), me, appOrigin(req)) });
    }
    if (path === "/api/billing/confirm" && method === "POST") {
      checkWrite(req);
      const paid = await paidSession(String((await readBody(req)).session ?? ""));
      if (paid) await changeState((s) => settle(s, paid));
      return send(res, 200, { ok: true, paid: !!paid });
    }

    if (path === "/api/me" && method === "GET") return send(res, 200, { me: meJson(me) });
    if (path === "/api/me/alerts") {
      if (!me) throw new HttpError(401, "Sign in to continue.", "auth");
      if (method === "GET") return send(res, 200, { ok: true, on: await alertsOn(me) });
      if (method === "POST") { checkWrite(req); return send(res, 200, { ok: true, on: await setAlerts(me, (await readBody(req)).on === true) }); }
    }
    if (path === "/api/auth/request" && method === "POST") { checkWrite(req); return send(res, 200, await requestLink(req, await readBody(req))); }
    if (path === "/api/auth/logout" && method === "POST") { checkWrite(req); await logout(req, res); return send(res, 200, { ok: true }); }
    if (path === "/api/me/name" && method === "POST") {
      checkWrite(req);
      if (!me) throw new HttpError(401, "Sign in to continue.", "auth");
      const name = await updateName(me, String((await readBody(req)).name ?? ""));
      await changeState((s) => { const h = s.holders.find((x) => x.id === me.holderId); if (h) h.name = name; });
      return send(res, 200, { me: meJson({ ...me, name }) });
    }
    if (path === "/api/state" && method === "GET") {
      const [s, saved, frozen] = await Promise.all([readState(), savedOf(me), frozenUserIds(), rememberLanguage(me, req.headers["x-lang"])]);
      return send(res, 200, { me: meJson(me), state: viewFor(s, me, actor.principal, saved, frozen) });
    }
    const m = path.match(/^\/api\/actions\/([A-Za-z]+)$/);
    if (m && method === "POST") {
      checkWrite(req);
      const name = m[1];
      const body = await readBody(req);
      const frozen = await frozenUserIds();
      actor.frozen = frozen;
      if (me && frozen.has(me.id) && !ALLOWED_WHILE_FROZEN.has(name)) {
        await logAction(me.email, name, false, "account frozen");
        return send(res, 200, { ok: false, error: NEUTRAL_REFUSAL });
      }
      if (name === "toggleSaved") {
        if (!me) throw new HttpError(401, "Sign in to save stores.", "auth");
        const shopId = String((body.args as unknown[])?.[0] ?? "");
        const del = await q("delete from saved_shops where user_id = $1 and shop_id = $2", [me.id, shopId]);
        if (!del.rowCount) await q("insert into saved_shops (user_id, shop_id) values ($1, $2) on conflict do nothing", [me.id, shopId]);
        const [s, saved] = await Promise.all([readState(), savedOf(me)]);
        return send(res, 200, { ok: true, state: viewFor(s, me, actor.principal, saved, frozen) });
      }
      try {
        let had = new Set<string>();
        const { result, state } = await changeState((s) => { had = new Set(s.notifications.map((n) => n.id)); if (me) ensureHolder(s, me); return applyAction(s, name, body.args, actor); });
        await logAction(me?.email ?? actor.principal, name, true);
        await sendAlerts(state, state.notifications.filter((n) => !had.has(n.id)), () => appOrigin(req), me);
        return send(res, 200, { ok: true, id: result, state: viewFor(state, me, actor.principal, await savedOf(me), frozen) });
      } catch (e) {
        if (e instanceof DemoError) { await logAction(me?.email ?? actor.principal, name, false, e.message); return send(res, 200, { ok: false, error: e.message }); }
        throw e;
      }
    }
    throw new HttpError(404, "Not found.");
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { ok: false, error: e.message, code: e.code });
    console.error("[api]", e);
    await recordError({ source: "server", message: e instanceof Error ? e.message : String(e), detail: `${method} ${path}\n${e instanceof Error ? e.stack ?? "" : ""}`, path });
    return send(res, 500, { ok: false, error: "Something went wrong on our side. Please try again." });
  }
}
