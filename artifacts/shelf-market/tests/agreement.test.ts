/**
 * Offers already issued must keep their exact text forever: each records its template edition and a fingerprint
 * of the text. These fixtures are real offers frozen at the time; if a wording change alters an older edition,
 * this fails. New wording belongs in a new edition (CURRENT_TEMPLATE + 1), never in an existing one.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildAgreement } from "@/lib/agreement";
import type { Contract } from "@/lib/types";

const fixtures = JSON.parse(readFileSync(path.join(process.cwd(), "tests/fixtures/issued-agreements.json"), "utf8")) as { name: string; contract: Contract; v: number; fingerprint: string }[];

for (const f of fixtures) {
  test(`issued offer text unchanged: ${f.name}`, () => {
    const v = f.contract.versions.find((x) => x.v === f.v)!;
    const doc = buildAgreement(f.contract, v);
    assert.equal(doc.fingerprint, f.fingerprint);
  });
}
