/** Shared setup for the tests: a clean marketplace, signed-in people, and a real (non-sample) approved store. */
import { applyAction, type Actor } from "../server/policy";
import { emptyState } from "@/lib/seed";
import { normalize } from "@/lib/state";
import { buildAgreement } from "@/lib/agreement";
import { today } from "@/lib/util";
import type { State } from "@/lib/types";

export const person = (id: string, isAdmin = false): Actor => ({
  me: { id, email: `${id}@inraf.test`, name: id.toUpperCase(), isAdmin, holderId: `h-u-${id}` } as Actor["me"],
  principal: `u:${id}`,
});
export const visitor: Actor = { me: null, principal: "v:visitor" };

/** A marketplace with no sample stores or holders. */
export function freshState(): State {
  const s = normalize({ ...emptyState(), migratedFromV1: "test" } as Partial<State>);
  s.shops = []; s.holders = [];
  return s;
}

export const PHOTO = "data:image/png;base64,iVBORw0KGgo=";

export function world() {
  const s = freshState();
  const admin = person("admin", true), owner = person("owner"), maker = person("maker"), maker2 = person("maker2"), stranger = person("stranger");
  const act = (name: string, args: unknown[], who: Actor) => applyAction(s, name, args, who);
  const shopId = act("createShop", [{
    name: "Loja Alfama", country: "PT", city: "Lisbon", location: "Rua A 1", business: "4773", width: 4, depth: 4,
    bricks: [0, 1, 2, 3, 4, 5], tiers: 2, price: 80, categories: ["craft"], restrictions: [], hue: 12,
    photos: [{ url: PHOTO, kind: "front", source: "owner", addedAt: today() }, { url: PHOTO, kind: "shelf", source: "owner", addedAt: today() }],
  }], owner)!;
  act("updateShop", [shopId, { registration: "PT-123" }], owner);
  act("setShopStatus", [shopId, "approved", "ok"], admin);
  const contract = (id: string) => s.contracts.find((c) => c.id === id)!;
  /** Owner issues the offer, InRaf approves, the maker accepts the exact text. */
  const agree = (cid: string, who: Actor) => {
    act("sign", [cid, "owner", "Owner Name", false, {}], owner);
    act("approveContract", [cid], admin);
    const c = contract(cid); const v = c.versions.find((x) => x.status === "awaiting")!;
    act("sign", [cid, "holder", "Maker Name", false, { fingerprint: buildAgreement(c, v).fingerprint }], who);
  };
  return { s, act, admin, owner, maker, maker2, stranger, shopId, contract, agree };
}

/** Expect `fn` to throw a message matching `re`. */
export function throwsLike(fn: () => unknown, re: RegExp) {
  try { fn(); } catch (e) {
    const m = String((e as Error).message);
    if (!re.test(m)) throw new Error(`Threw "${m}", expected ${re}`);
    return;
  }
  throw new Error(`Did not throw (expected ${re})`);
}
