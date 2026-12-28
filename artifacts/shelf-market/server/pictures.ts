/**
 * Product pictures a maker adds to a shelf request. Kept in their own table, never in the shared marketplace document,
 * so they are only ever sent to the maker, the shop they asked, and the InRaf team. Deleting the maker's account
 * deletes them (foreign key).
 */
import { HttpError, q } from "./db";
import type { Me } from "./auth";
import type { State } from "../src/lib/types";
import { contractStatus } from "../src/lib/selectors";

export const PICTURES_SCHEMA = `
create table if not exists request_pictures (
  contract_id text not null, n int not null,
  maker_user_id text not null references users(id) on delete cascade,
  product text not null default '', data text not null, created_at timestamptz not null default now(),
  primary key (contract_id, n)
);`;
let made: Promise<unknown> | null = null;
const ready = () => (made ??= q(PICTURES_SCHEMA).catch((e) => { made = null; throw e; }));

export const MAX_PICTURES = 6;
/** Each kind of picture has its own numbers in the same table: products, certificates, and the shelf at the start and end. */
const KINDS = { product: 0, certificate: 100, start: 200, end: 300 } as const;
export type PictureKind = keyof typeof KINDS;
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
  const kind = (body.kind ?? "product") as PictureKind;
  if (!Object.hasOwn(KINDS, kind)) throw new HttpError(400, "Unknown kind of picture.");
  const maker = c.holderId === me.holderId, owner = s.shops.find((x) => x.id === c.shopId)?.ownerUserId === me.id;
  if (!maker && !owner) throw new HttpError(404, "Contract not found.");
  if (kind === "start" || kind === "end") {
    // Evidence for the shelf's condition: only by whoever wrote that record, and never after the other side confirmed it.
    const h = c.handovers?.[kind];
    if (!h || h.by !== (owner ? "owner" : "holder")) throw new HttpError(400, "Record the shelf's condition first.");
    if (h.confirmed) throw new HttpError(400, "Both sides already confirmed this record.");
  } else {
    if (!maker) throw new HttpError(404, "Contract not found.");
    if (contractStatus(c) !== "awaiting") throw new HttpError(400, "Pictures can only be added while the request is open.");
    // InRaf checked the certificate it saw: a new picture would hide behind that check.
    if (kind === "certificate" && c.application?.products?.some((p) => p.certificate?.checked)) throw new HttpError(400, "InRaf already checked these certificates.");
  }
  const list = Array.isArray(body.pictures) ? body.pictures as { product?: unknown; url?: unknown }[] : [];
  if (!list.length || list.length > MAX_PICTURES) throw new HttpError(400, `Add up to ${MAX_PICTURES} pictures.`);
  const rows = list.map((p) => ({ product: String(p?.product ?? "").slice(0, 80), url: pictureOk(p?.url) }));
  if (rows.some((r) => !r.url)) throw new HttpError(400, "Pictures must be JPEG, PNG or WebP, and not too large.");
  await ready();
  // One statement, so a failed upload never leaves half of a set behind.
  await q(`with gone as (delete from request_pictures where contract_id = $1 and n >= $7::int + $3::int and n < $7::int + 100)
    insert into request_pictures (contract_id, n, maker_user_id, product, data)
    select $1, $7::int + t.n, $2, t.product, t.data from unnest($4::int[], $5::text[], $6::text[]) as t(n, product, data)
    on conflict (contract_id, n) do update set maker_user_id = excluded.maker_user_id, product = excluded.product, data = excluded.data, created_at = now()`,
  [contractId, me.id, rows.length, rows.map((_, i) => i), rows.map((r) => r.product), rows.map((r) => r.url), KINDS[kind]]);
  return { ok: true, count: rows.length };
}

export async function getPictures(s: State, me: Me | null, contractId: string) {
  if (!me) throw new HttpError(401, "Sign in to continue.", "auth");
  const c = contractFor(s, contractId);
  const owner = s.shops.find((x) => x.id === c.shopId)?.ownerUserId === me.id;
  if (c.holderId !== me.holderId && !owner && !me.isAdmin) throw new HttpError(404, "Contract not found.");
  await ready();
  const r = await q<{ n: number; product: string; data: string; created_at: Date }>("select n, product, data, created_at from request_pictures where contract_id = $1 order by n", [contractId]);
  return { ok: true, pictures: r.rows.map((x) => ({ product: x.product, url: x.data, at: x.created_at, kind: (Object.keys(KINDS) as PictureKind[]).findLast((k) => x.n >= KINDS[k])! })) };
}
