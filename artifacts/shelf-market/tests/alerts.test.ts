/** Email alerts: who gets one, about what, in which language, only once, and never at the cost of the action itself. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { PHOTO, world } from "./helpers";
import { EMAILED_TITLES, addReminders, addTeamReminders, alertEmail, emailWhen } from "@/lib/alerts";
import { buildAgreement } from "@/lib/agreement";
import { addDays, addMonths, today } from "@/lib/util";
import { type Locale, addDict, missing } from "@/i18n/core";
import type { State } from "@/lib/types";
import ar from "@/i18n/locales/ar";
import tr from "@/i18n/locales/tr";
import pt from "@/i18n/locales/pt";

function rented() {
  const w = world();
  const cid = w.act("requestContract", [{ shopId: w.shopId, slot: 0, holderId: w.maker.me!.holderId, start: today(), months: 6 }], w.maker)!;
  w.agree(cid, w.maker);
  return { ...w, cid, bills: () => w.s.invoices.filter((i) => i.contractId === cid && !i.voidedAt) };
}
const rem = (s: State) => s.notifications.filter((n) => n.id.startsWith("rem-"));
const only = (s: State, title: string) => rem(s).filter((n) => n.title === title).map((n) => `${n.role}>${n.userIds!.join()}`).sort();

test("rent reminders: three days before to the maker, late to both, once each, and nothing for paid or old ones", () => {
  const w = rented(), rent = w.bills().find((i) => i.kind === "rent")!;
  for (const i of w.s.invoices) if (i !== rent) i.paidAt = "2020-01-01T00:00:00Z";
  w.s.serviceFees = []; w.s.planInvoices = [];
  addReminders(w.s, addDays(rent.dueDate, -4)); assert.equal(rem(w.s).length, 0);
  addReminders(w.s, addDays(rent.dueDate, -3)); addReminders(w.s, rent.dueDate);
  assert.deepEqual(only(w.s, "Payment due soon"), ["holder>u:maker"]);
  addReminders(w.s, addDays(rent.dueDate, 1)); addReminders(w.s, addDays(rent.dueDate, 5));
  assert.deepEqual(only(w.s, "Payment overdue"), ["holder>u:maker", "owner>u:owner"]);
  assert.equal(rem(w.s).length, 3);
  assert.ok(rem(w.s)[0]!.body.includes(rent.total.toFixed(2)) && rem(w.s)[0]!.body.includes("Loja Alfama"));

  const fresh = () => { w.s.notifications = []; return w.s; };
  addReminders(fresh(), addDays(rent.dueDate, 30)); assert.equal(rem(w.s).length, 0, "old debts aren't dug up");
  rent.reported = { at: `${rent.dueDate}T10:00:00Z`, paidOn: rent.dueDate, method: "Bank transfer", reference: "" };
  addReminders(fresh(), addDays(rent.dueDate, 2)); assert.equal(rem(w.s).length, 0, "the maker said it's paid: no chasing");
  addReminders(w.s, addDays(rent.dueDate, 3)); assert.deepEqual(only(w.s, "Payment to confirm"), ["owner>u:owner"]);
  rent.voidedAt = "x"; addReminders(fresh(), addDays(rent.dueDate, 3)); assert.equal(rem(w.s).length, 0);
});

test("the shop is reminded to pay out last month's sales, and InRaf's own invoices go only to who owes them", () => {
  const w = rented();
  for (const i of w.s.invoices) i.paidAt = "x";
  const o = { id: "o1", tokenId: w.s.tokens[0]!.id, shopId: w.shopId, holderId: w.maker.me!.holderId, channel: "till", payment: "captured", payout: "pending", net: 12.5, createdAt: "2026-11-20T10:00:00Z" };
  w.s.orders.push(o as never, { ...o, id: "o2", net: 7.5 } as never, { ...o, id: "o3", payout: "settled", net: 99 } as never);
  w.s.serviceFees = [{ id: "f1", ref: "FEE-1", contractId: w.cid, holderId: o.holderId, shopId: w.shopId, label: "Fee", amount: 8, dueDate: "2026-12-06" } as never];
  w.s.planInvoices = [{ id: "p1", ref: "PLN-1", shopId: w.shopId, label: "Plan", amount: 19, dueDate: "2026-12-06" } as never];
  addReminders(w.s, "2026-12-03"); addReminders(w.s, "2026-12-04"); addReminders(w.s, "2026-12-08");
  assert.deepEqual(only(w.s, "Sales money due soon"), ["owner>u:owner"]);
  assert.deepEqual(only(w.s, "Sales money overdue"), ["holder>u:maker", "owner>u:owner"]);
  assert.ok(rem(w.s).filter((n) => n.title.startsWith("Sales")).every((n) => n.body.includes("€20.00")));
  assert.deepEqual(rem(w.s).filter((n) => n.title.startsWith("InRaf")).map((n) => `${n.role}:${n.id}`).sort(), ["holder:rem-late-f1", "holder:rem-soon-f1", "owner:rem-late-p1", "owner:rem-soon-p1"]);
});

test("emails are translated, right to left in Arabic, escape what people typed and only link to InRaf", () => {
  const dicts = { ar, tr, pt };
  for (const l of ["ar", "tr", "pt"] as const) {
    addDict(l, dicts[l]); missing.clear();
    for (const title of EMAILED_TITLES) alertEmail(l, [{ role: "owner", title, body: "", link: "/x" }], "https://inraf.com", "https://inraf.com/s");
    // Real notices, as the marketplace writes them.
    const w = rented();
    w.act("requestContract", [{ shopId: w.shopId, slot: 1, holderId: w.maker2.me!.holderId, start: today(), months: 6 }], w.maker2);
    const inv = w.bills()[0]!;
    w.act("reportInvoicePaid", [inv.id, { paidOn: today(), method: "Bank transfer" }], w.maker); w.act("confirmInvoicePaid", [inv.id, {}], w.owner);
    for (const d of [-3, 1]) { const i = w.bills()[1]!; addReminders(w.s, addDays(i.dueDate, d)); }
    addTeamReminders(w.s, { leads: { count: 2, last: "9" }, requests: { count: 1, last: "4" } });
    w.s.notifications.push({ id: "t1", at: "", role: "admin", title: "Plan payment reported", body: "Loja says PLN-1 (€19.00) was paid on 5 January 2027. Confirm once it has arrived.", read: false });
    const sent = w.s.notifications.filter(emailWhen);
    assert.ok(sent.length >= 11 && ["New store awaiting approval", "Contract awaiting approval"].every((x) => sent.some((n) => n.title === x)));
    for (const n of sent) { const m = alertEmail(l, [n], "https://inraf.com", "https://inraf.com/s"); assert.ok(!m.text.includes(n.body), `${l}: not translated: ${n.body}`); }
    assert.deepEqual([...(missing.get(l) ?? [])], [], `${l} has no missing texts`);
  }
  assert.match(alertEmail("ar", [{ role: "holder", title: "Low stock", body: "x" }], "https://inraf.com", "https://inraf.com/s").html, /dir="rtl"/);
  const bad = alertEmail("en", [{ role: "holder", title: "Low stock", body: `<img src=x onerror=1> & "Bob's"`, link: "//evil.example" }, { role: "holder", title: "Sold out", body: "b", link: "https://evil.example" }], "https://inraf.com", "https://inraf.com/s");
  assert.ok(!bad.html.includes("<img") && !bad.html.includes("evil.example") && !bad.text.includes("evil.example"));
  assert.equal(bad.subject, "2 updates from InRaf");
  for (const role of ["admin", "customer"] as const) assert.equal(emailWhen({ role, title: "Low stock" }), null);
});

const url = process.env.TEST_DATABASE_URL ?? "";
test("the team is told about new sign-ups and data requests once, and only about what waits for them", () => {
  const { s } = world(), w = (n: number, last: string) => ({ leads: { count: n, last }, requests: { count: 0, last: "" } });
  s.notifications = [];
  assert.equal(addTeamReminders(s, w(0, "")), 0); assert.equal(addTeamReminders(s, w(2, "7")), 1); assert.equal(addTeamReminders(s, w(2, "7")), 0); assert.equal(addTeamReminders(s, w(3, "8")), 1);
  assert.ok(s.notifications.every((n) => n.role === "admin" && emailWhen(n) === "now" && !n.userIds));
  for (const title of ["Contract active", "Payment captured"]) assert.equal(emailWhen({ role: "admin", title }), null);
  assert.match(alertEmail("en", s.notifications.slice(0, 1), "https://inraf.com", "x").text, /on the InRaf team/);
});

test("database: emails go out once, to the other side, in their language, and can be stopped", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  const name = new URL(url).pathname.slice(1);
  assert.match(name, /test/, `refusing to run against database "${name}" (name must contain "test")`);
  const pg = (await import("pg")).default, own = new URL(url); own.pathname = `/${name}_alerts`;
  const root = new pg.Client({ connectionString: url });
  await root.connect();
  await root.query(`drop database if exists "${name}_alerts"`); await root.query(`create database "${name}_alerts"`);
  await root.end();
  Object.assign(process.env, { DATABASE_URL: own.toString(), ADMIN_EMAILS: "team@inraf.test", VITE_SHOP_WALKIN: "on", RESEND_API_KEY: "test-key", APP_URL: "https://inraf.test", CRON_SECRET: "a-long-enough-test-secret" });

  // Stands in for the email service: nothing leaves this computer.
  type Mail = { to: string[]; subject: string; text: string; html: string; headers: Record<string, string> };
  let box: Mail[] = [], answer = 200; const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const u = String(input);
    if (!u.startsWith("https://api.resend.com")) return real(input, init);
    if (answer >= 300) return new Response("{}", { status: answer });
    const b = JSON.parse(String(init!.body)) as Mail | Mail[];
    box.push(...(Array.isArray(b) ? b : [b]));
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  const got = () => { const l = box.map((m) => `${m.to[0]!.split("@")[0]}: ${m.subject}`).sort(); return l; };

  const { q, closePool, readState, changeState } = await import("../server/db");
  const handler = (await import("../server/handler")).default;
  const server = createServer((req: IncomingMessage, res: ServerResponse) => void handler(req, res));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  t.after(async () => { globalThis.fetch = real; server.close(); server.closeAllConnections(); await closePool(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  type Reply = { ok?: boolean; on?: boolean; id?: string; error?: string; emailed?: number; state: State };
  const call = async (who: string, path: string, body?: unknown, lang: Locale = "en"): Promise<Reply> => (await real(base + path, {
    method: body ? "POST" : "GET", headers: { ...(who ? { cookie: `inraf_session=${who}` } : {}), "content-type": "application/json", "x-lang": lang, authorization: `Bearer ${process.env.CRON_SECRET}` }, body: body ? JSON.stringify(body) : undefined })).json() as never;
  const act = async (who: string, action: string, ...args: unknown[]) => { const r = await call(who, `/actions/${action}`, { args }); assert.equal(r.ok, true, `${action}: ${r.error}`); return r; };
  const cron = () => call("", "/cron/mirror-check");
  await readState();
  for (const id of ["owner", "maker", "rival", "team"]) {
    await q("insert into users (id, email, name) values ($1, $2, $3)", [id, `${id}@inraf.test`, id === "owner" ? "Ana" : id === "maker" ? "Rita" : id]);
    await q("insert into sessions (id_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')", [createHash("sha256").update(id).digest("hex"), id]);
  }
  await call("owner", "/state", undefined, "pt"); // Ana uses the site in Portuguese

  const photos = [{ url: PHOTO, kind: "front", source: "owner", addedAt: today() }, { url: PHOTO, kind: "shelf", source: "owner", addedAt: today() }];
  const shopId = (await act("owner", "createShop", { name: "Blue Door", country: "PT", city: "Lisbon", location: "Rua B", business: "4773", width: 4, depth: 4, bricks: [0, 1], tiers: 1, price: 50, categories: ["craft"], restrictions: [], hue: 12, photos })).id!;
  await act("owner", "updateShop", shopId, { registration: "PT-1" });
  assert.deepEqual(got(), ["team: InRaf: New store awaiting approval"], "the team, not the owner who did it"); assert.ok(box[0]!.text.includes("Blue Door") && box[0]!.text.includes("https://inraf.test/admin?tab=stores"));
  box = [];
  await act("team", "setShopStatus", shopId, "approved", "ok");
  assert.equal(box.length, 1); assert.equal(box[0]!.to[0], "owner@inraf.test"); assert.match(box[0]!.html, /lang="pt-PT"/); assert.ok(!box[0]!.text.includes("is now approved"));
  assert.match(box[0]!.headers["List-Unsubscribe"]!, /^<https:\/\/inraf\.test\/api\/alerts\/stop\?token=[\w-]{20,}>$/);

  box = [];
  const holderId = "h-u-maker", cid = (await act("maker", "requestContract", { shopId, slot: 0, holderId, start: today(), months: 6 })).id!;
  assert.deepEqual(box.map((m) => m.to[0]).sort(), ["owner@inraf.test", "team@inraf.test"], "the shop decides, the team approves");
  box = box.filter((m) => m.to[0] === "owner@inraf.test"); assert.ok(box[0]!.text.includes("Rita") && box[0]!.text.includes(`https://inraf.test/contracts/${cid}`));

  // The email service is down: the action still works, and the daily job sends it later.
  box = []; answer = 500;
  await act("owner", "sign", cid, "owner", "Ana Silva", false, {});
  assert.equal((await readState()).contracts.find((c) => c.id === cid)!.versions[0]!.ownerSig?.name, "Ana Silva");
  assert.equal(box.length, 0); answer = 200;
  await q("update email_outbox set claimed_at = now() - interval '1 hour' where done_at is null");
  const joined = await call("", "/leads", { side: "maker", name: "Zed Lead", email: "zed@lead.test", business: "Soap", area: "Lisbon", details: "x", consent: true }); assert.equal(joined.ok, true, joined.error);
  await cron(); assert.deepEqual(got(), ["maker: InRaf: Formal rental offer received", "team: InRaf: New sign-ups"]);
  assert.ok(!JSON.stringify(box).includes("Zed"), "no personal details in the team email"); assert.ok(!(await call("rival", "/state")).state.notifications.some((n) => n.title === "New sign-ups"));
  box = []; await cron(); assert.deepEqual(got(), [], "never twice");

  await act("team", "approveContract", cid, "Team");
  const c = (await readState()).contracts.find((x) => x.id === cid)!;
  box = []; await act("maker", "sign", cid, "holder", "Rita", false, { fingerprint: buildAgreement(c, c.versions[0]!).fingerprint });
  assert.deepEqual(box.map((m) => m.to[0]), ["owner@inraf.test"]);

  // Today's payments: one email to the maker with all of them, none to the shop yet, then never again.
  await changeState((s) => { for (const i of s.invoices) i.dueDate = i.kind === "deposit" ? today() : addMonths(today(), 2); s.serviceFees = []; });
  box = []; await Promise.all([cron(), cron()]);
  assert.deepEqual(box.map((m) => m.to[0]), ["maker@inraf.test"], "two jobs at once send it once"); assert.ok(box[0]!.text.includes("Security deposit") && box[0]!.text.includes("€50.00"));
  assert.ok((await call("maker", "/state")).state.notifications.some((n) => n.title === "Payment due soon"), "also shown on the site");
  assert.ok(!(await call("rival", "/state")).state.notifications.some((n) => n.title === "Payment due soon"));

  // Sales: nothing during the day, one summary at night. Low stock: at once.
  const token = (await readState()).tokens.find((x) => x.contractId === cid)!;
  await changeState((s) => { s.listings.push({ id: "l1", tokenId: token.id, shopId, holderId, name: "Mug", sku: "M", status: "active", retail: 10, taxRate: 0, available: 9, initialQty: 9, createdAt: new Date().toISOString() } as never); });
  box = []; await act("owner", "recordTillSale", "l1", 1); await act("owner", "recordTillSale", "l1", 1); assert.deepEqual(got(), []);
  await act("owner", "recordTillSale", "l1", 5); assert.deepEqual(got(), ["maker: InRaf: Low stock"]);
  box = []; await cron(); assert.deepEqual(got(), ["maker: 3 updates from InRaf"]); assert.equal(box[0]!.text.split("Sale at the store").length - 1, 3);

  // Stopping: from the email without signing in, or on the site.
  const stop = new URL(box[0]!.headers["List-Unsubscribe"]!.slice(1, -1));
  assert.equal((await call("maker", "/me/alerts")).on, true); assert.equal((await real(`${base}/me/alerts`)).status, 401);
  await call("", "/alerts/stop?token=wrong-token-wrong-token-1", {}); assert.equal((await call("maker", "/me/alerts")).on, true);
  await real(`${base}/alerts/stop${stop.search}`); assert.equal((await call("maker", "/me/alerts")).on, true, "opening the link alone changes nothing");
  const one = await real(`${base}/alerts/stop${stop.search}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
  assert.equal(one.status, 200); assert.equal((await call("maker", "/me/alerts")).on, false);
  box = []; await act("owner", "recordTillSale", "l1", 1); await cron(); assert.deepEqual(got(), []);
  assert.equal((await call("maker", "/me/alerts", { on: true })).on, true);
  await act("owner", "recordTillSale", "l1", 1); assert.deepEqual(got(), ["maker: InRaf: Sold out"]);

  process.env.EMAIL_ALERTS = "off"; box = [];
  await act("maker", "requestContract", { shopId, slot: 1, holderId, start: today(), months: 6 }); assert.deepEqual(got(), []); delete process.env.EMAIL_ALERTS;
  assert.equal(Number((await q<{ n: string }>("select count(*) as n from app_errors where message like 'Email alerts%' and message not like '%answered 500'")).rows[0]!.n), 0, "no hidden errors");
});
