/** Launch sign-ups (server/leads.ts): what the form accepts, and how it is stored, limited and deleted. */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import { cleanLead, listLeads, purgeOldLeads, submitLead, updateLead } from "../server/leads";

const good = { side: "shop", name: "Test Owner", email: "Owner@Example.test", business: "Test shop", consent: true };
const from = (ip: string) => ({ headers: { "x-forwarded-for": ip }, socket: {} }) as unknown as IncomingMessage;

test("the form needs a side, a name, a real email, a business and consent", () => {
  assert.equal(cleanLead(good).email, "owner@example.test");
  for (const bad of [{ side: "admin" }, { name: " " }, { email: "nope" }, { business: "" }, { consent: "yes" }]) assert.throws(() => cleanLead({ ...good, ...bad }));
  assert.equal(cleanLead({ ...good, heard: "<script>" }).heard, "");
  assert.equal(cleanLead({ ...good, details: "x".repeat(5000) }).details.length, 1500);
});

const url = process.env.TEST_DATABASE_URL ?? "";
test("database: sign-ups are stored once, limited and deleted", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  const name = new URL(url).pathname.slice(1);
  assert.match(name, /test/, `refusing to run against database "${name}" (name must contain "test")`);
  const own = new URL(url); own.pathname = `/${name}_leads`;
  const pg = (await import("pg")).default;
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(`create database "${name}_leads"`).catch((e: { code?: string }) => { if (e.code !== "42P04") throw e; });
  await admin.end();
  process.env.DATABASE_URL = own.toString();
  const { q, closePool } = await import("../server/db");
  t.after(() => closePool());
  await q("drop table if exists launch_leads");

  await submitLead(from("10.0.0.1"), good);
  await submitLead(from("10.0.0.1"), { ...good, business: "New name" });
  let all = await listLeads();
  assert.equal(all.length, 1);
  assert.equal(all[0].business, "New name");

  await submitLead(from("10.0.0.2"), { ...good, email: "bot@example.test", website: "https://spam.test" });
  assert.equal((await listLeads()).length, 1, "the hidden field stops bots");

  for (let i = 0; i < 5; i++) await submitLead(from("10.0.0.3"), { ...good, email: `p${i}@example.test` });
  await assert.rejects(() => submitLead(from("10.0.0.3"), { ...good, email: "p6@example.test" }), /Too many requests/);

  await updateLead(all[0].id, { status: "interviewed", note: "Would pay" }, "team");
  all = await listLeads();
  assert.equal(all.find((l) => l.business === "New name")?.status, "interviewed");
  await assert.rejects(() => updateLead(all[0].id, { status: "vip" }, "team"), /Invalid status/);

  await q("update launch_leads set updated_at = now() - interval '13 months' where email = 'p0@example.test'");
  await purgeOldLeads();
  assert.ok(!(await listLeads()).some((l) => l.email === "p0@example.test"), "deleted after twelve months");
  const one = (await listLeads())[0];
  await updateLead(one.id, { remove: true }, "team");
  assert.ok(!(await listLeads()).some((l) => l.id === one.id));
});
