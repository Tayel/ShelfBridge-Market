/** The rental journey: request, offer, InRaf review, acceptance of the exact text, execution, renewal, ending. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAgreement } from "@/lib/agreement";
import { today } from "@/lib/util";
import { throwsLike, world } from "./helpers";

test("a rental from request to execution", () => {
  const { s, act, admin, owner, maker, stranger, shopId, contract } = world();
  const cid = act("requestContract", [{ shopId, slot: 0, start: today(), months: 6 }], maker)!;
  const c = contract(cid);
  assert.equal(c.holderId, maker.me!.holderId, "the holder is the signed-in account, not what the browser sent");
  assert.equal(c.versions[0].status, "awaiting");

  // The maker can't accept before the shop issues an offer and InRaf reviews it.
  throwsLike(() => act("sign", [cid, "holder", "Maker", false, {}], maker), /formal offer/);
  throwsLike(() => act("sign", [cid, "owner", "X", false, {}], stranger), /Only the store owner/);
  throwsLike(() => act("sign", [cid, "owner", "X", false, {}], maker), /Only the store owner/);
  act("sign", [cid, "owner", "Owner Name", false, {}], owner);
  assert.ok(c.versions[0].offer?.fingerprint, "offer carries a document fingerprint");
  throwsLike(() => act("sign", [cid, "holder", "Maker", false, {}], maker), /reviewing/);
  throwsLike(() => act("approveContract", [cid], owner), /InRaf team/);
  act("approveContract", [cid], admin);
  throwsLike(() => act("sign", [cid, "holder", "X", false, {}], stranger), /Only the shelf holder/);
  throwsLike(() => act("sign", [cid, "holder", "Maker", false, { fingerprint: "deadbeef" }], maker), /changed since you opened it/);
  throwsLike(() => act("sign", [cid, "holder", "   ", false, {}], maker), /full name/);

  const fp = buildAgreement(c, c.versions[0]).fingerprint;
  act("sign", [cid, "holder", "Maker Name", false, { fingerprint: fp }], maker);
  const v = c.versions[0];
  assert.equal(v.status, "executed");
  assert.equal(v.acceptance?.fingerprint, fp, "acceptance records the exact document");
  assert.ok(c.tokenId && s.tokens.some((t) => t.id === c.tokenId), "the shelf is now held");
  assert.equal(s.invoices.filter((i) => i.contractId === cid && i.kind === "rent").length, 6);
  assert.ok(s.audit.some((e) => e.action === "offer.accepted" && e.actor.includes("maker@inraf.test")), "audit names the real account");
  throwsLike(() => act("sign", [cid, "holder", "Again", false, { fingerprint: fp }], maker), /already|no version awaiting/);
});

test("who may rent", () => {
  const { act, owner, maker, visitor, shopId } = { ...world(), visitor: { me: null, principal: "v:x" } };
  throwsLike(() => act("requestContract", [{ shopId, slot: 0, start: today(), months: 6 }], visitor), /Sign in/);
  throwsLike(() => act("requestContract", [{ shopId, slot: 0, start: today(), months: 6 }], owner), /your own store/);
  throwsLike(() => act("requestContract", [{ shopId: "nope", slot: 0, start: today(), months: 6 }], maker), /not found/);
});

test("renewal and ending keep history", () => {
  const { s, act, maker, stranger, shopId, contract, agree } = world();
  const cid = act("requestContract", [{ shopId, slot: 0, start: today(), months: 6 }], maker)!;
  agree(cid, maker);
  throwsLike(() => act("newVersion", [cid, "renewal", { months: 6, monthlyRent: 80, note: "" }], stranger), /aren't a party/);
  act("newVersion", [cid, "renewal", { months: 6, monthlyRent: 90, note: "" }], maker);
  const c = contract(cid);
  assert.equal(c.versions.length, 2, "renewal adds a version, never overwrites");
  assert.equal(c.versions[0].status, "executed");
  assert.equal(c.versions[1].snapshot.terms.monthlyRent, 90);
  throwsLike(() => act("terminate", [cid, "x"], stranger), /aren't a party/);
  const paidBefore = s.invoices.filter((i) => i.contractId === cid && i.paidAt).length;
  act("terminate", [cid, "Closing the stall"], maker);
  assert.equal(c.versions.length, 2, "versions kept after ending");
  assert.equal(s.invoices.filter((i) => i.contractId === cid && i.paidAt).length, paidBefore, "paid invoices untouched");
});
