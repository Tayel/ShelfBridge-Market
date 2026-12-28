/**
 * Product pictures a maker adds to a shelf request. Kept in their own table, never in the shared marketplace document,
 * so they are only ever sent to the maker, the shop they asked, and the InRaf team. Deleting the maker's account
 * deletes them (foreign key).
 */
import { HttpError, q } from "./db";
import type { Me } from "./auth";
import type { State } from "../src/lib/types";
import { contractStatus } from "../src/lib/selectors";

const SCHEMA = `
create table if not exists request_pictures (
  contract_id text not null, n int not null,
  maker_user_id text not null references users(id) on delete cascade,
  product text not null default '', data text not null, created_at timestamptz not null default now(),
  primary key (contract_id, n)
);`;
let made: Promise<unknown> | null = null;
const ready = () => (made ??= q(SCHEMA).catch((e) => { made = null; throw e; }));

export const MAX_PICTURES = 6;
const MAX_LENGTH = 600_000;
/** The first bytes of each allowed type, as base64: what the file is, whatever its label says. */
const TYPES: Record<string, RegExp> = { jpeg: /^\/9j\//, png: /^iVBORw0KGgo/, webp: /^UklGR.{5,7}XRUJQ/ };

/** A real JPEG, PNG or WebP picture of a sensible size, or null. */
export function pictureOk(v: unknown): string | null {
  if (typeof v !== "string" || v.length > MAX_LENGTH) return null;
  const m = v.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  return m && TYPES[m[1]!]!.test(m[2]!) ? v : null;
}

const contractFor = (s: State, id: string) => s.contracts.find((c) => c.id === id) ?? (() => { throw new HttpError(404, "Contract not found."); })();

export async function savePictures(s: State, me: Me | null, contractId: string, body: Record<string, unknown>) {
  if (!me) throw new HttpError(401, "Sign in to continue.", "auth");
  const c = contractFor(s, contractId);
  if (c.holderId !== me.holderId) throw new HttpError(404, "Contract not found.");
  if (contractStatus(c) !== "awaiting") throw new HttpError(400, "Pictures can only be added while the request is open.");
  const list = Array.isArray(body.pictures) ? body.pictures as { product?: unknown; url?: unknown }[] : [];
  if (!list.length || list.length > MAX_PICTURES) throw new HttpError(400, `Add up to ${MAX_PICTURES} pictures.`);
  const rows = list.map((p) => ({ product: String(p?.product ?? "").slice(0, 80), url: pictureOk(p?.url) }));
  if (rows.some((r) => !r.url)) throw new HttpError(400, "Pictures must be JPEG, PNG or WebP, and not too large.");
  await ready();
  // One statement, so a failed upload never leaves half of a set behind.
  await q(`with gone as (delete from request_pictures where contract_id = $1 and n >= $3::int)
    insert into request_pictures (contract_id, n, maker_user_id, product, data)
    select $1, t.n, $2, t.product, t.data from unnest($4::int[], $5::text[], $6::text[]) as t(n, product, data)
    on conflict (contract_id, n) do update set product = excluded.product, data = excluded.data, created_at = now()`,
  [contractId, me.id, rows.length, rows.map((_, i) => i), rows.map((r) => r.product), rows.map((r) => r.url)]);
  return { ok: true, count: rows.length };
}

export async function getPictures(s: State, me: Me | null, contractId: string) {
  if (!me) throw new HttpError(401, "Sign in to continue.", "auth");
  const c = contractFor(s, contractId);
  const owner = s.shops.find((x) => x.id === c.shopId)?.ownerUserId === me.id;
  if (c.holderId !== me.holderId && !owner && !me.isAdmin) throw new HttpError(404, "Contract not found.");
  await ready();
  const r = await q<{ product: string; data: string }>("select product, data from request_pictures where contract_id = $1 order by n", [contractId]);
  return { ok: true, pictures: r.rows.map((x) => ({ product: x.product, url: x.data })) };
}
