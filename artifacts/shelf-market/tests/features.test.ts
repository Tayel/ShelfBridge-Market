/** Admin feature switches: off by default, admin-only, audited, survive save and reload. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { FEATURES, featureOn } from "@/lib/features";
import { normalize } from "@/lib/state";
import { throwsLike, world } from "./helpers";

test("feature switches", () => {
  const { s, act, admin, owner } = world();
  for (const f of FEATURES) assert.equal(featureOn(s, f.key), false, `${f.key} starts off`);
  throwsLike(() => act("setFeature", ["intelligence", true], owner), /InRaf team/);
  throwsLike(() => act("setFeature", ["teleport", true], admin), /Unknown feature/);
  act("setFeature", ["intelligence", true], admin);
  assert.equal(featureOn(s, "intelligence"), true);
  assert.equal(s.features?.intelligence?.updatedBy, "admin@inraf.test");
  assert.ok(s.audit.some((e) => e.action === "feature.on" && e.actor.includes("admin@inraf.test")));
  act("setFeature", ["intelligence", "yes"], admin); // anything but true means off
  assert.equal(featureOn(s, "intelligence"), false);
  assert.equal(featureOn(normalize(JSON.parse(JSON.stringify(s))), "intelligence"), false);
  act("setFeature", ["map", true], admin);
  assert.equal(featureOn(normalize(JSON.parse(JSON.stringify(s))), "map"), true);
});
