import { useEffect, useRef } from "react";
import type { SpaceId } from "./spaces";
import type { WalkInInfo } from "@/lib/trust-facts";

export type Country = "pt" | "hu" | "tr" | "eg" | "ae";
export type Lang = "en" | "ar" | "tr" | "pt";

export type WalkInShop = {
  id: string;
  country: Country;
  name: string;
  /** Show only these spaces. Leave out to show all 16. */
  only?: SpaceId[];
  /** Your own names for spaces, in the page's language, for example { vit: "3 · Pastry vitrine" } */
  names?: Partial<Record<SpaceId, string>>;
  /** Send all 16 spaces. One that is left out counts as for rent at a sample price. */
  spaces: Partial<Record<SpaceId, {
    forRent: boolean;
    /** how many units of this space are offered at that rent. Leave out for 1. */
    units?: number;
    /** monthly rent in the shop's own currency: EUR, HUF, TRY, EGP or AED */
    rent?: number;
    /** the maker already renting it. Image links must allow cross-origin loading. */
    tenant?: { brand: string; about?: string; products: { name: string; price?: number; image: string }[] };
  }>>;
};

export type SpaceRequest = {
  shop: string; space: SpaceId; rent: number; brand: string;
  style: "cut" | "box" | "frame"; size: number;
  items: { name: string; price: number | ""; image: string }[]; // image is a data: URL
};

export type SpacesChange = { shop: string; name: string; spaces: Record<SpaceId, { forRent: boolean; rent: number }> };

type Props = {
  shop: WalkInShop;
  role: "renter" | "shopper" | "owner";
  lang: Lang;
  /** facts about the shop, its spaces and rentals, already in the page's language */
  info?: WalkInInfo;
  /** go straight to one space, for example from the list of spaces */
  openSpace?: SpaceId;
  /** change it to go to `openSpace` again after the person walked away from it */
  openAgain?: number;
  onRequest?: (r: SpaceRequest) => void;
  /** arrives on every switch, rent change and letter of the shop name: debounce before saving */
  onSpacesChange?: (c: SpacesChange) => void;
  /** The person tapped a space in 3D */
  onSpaceOpened?: (space: SpaceId) => void;
  /** Picture only, for "Explore your space": no panels, starts inside, and follows changes to `shop` live */
  slim?: boolean;
  /** Start inside instead of on the street */
  startInside?: boolean;
  className?: string;
};

/** The walk-in lives in /public/walkin and runs in its own frame, so it cannot affect the rest of the site. */
export function ShopWalkIn({ shop, role, lang, openSpace, openAgain, info, onRequest, onSpacesChange, onSpaceOpened, slim, startInside, className }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const live = useRef({ shop, info, openSpace, onRequest, onSpacesChange, onSpaceOpened });
  live.current = { shop, info, openSpace, onRequest, onSpacesChange, onSpaceOpened };
  const firstLang = useRef(lang);

  const post = (message: object) =>
    frame.current?.contentWindow?.postMessage(message, window.location.origin);

  // The 3D shop ignores "open" while its camera is moving, so ask again until it has arrived. `asked` holds the spaces
  // we sent it to: one that opens late, after the person has moved on, must not change what they chose since.
  const want = useRef<SpaceId | null>(null);
  const asked = useRef(new Set<string>());
  const again = useRef(0);
  const tapped = useRef<SpaceId | null>(null);
  const goTo = (space: SpaceId | undefined) => {
    window.clearInterval(again.current);
    want.current = space ?? null;
    if (!space) return post({ type: "inraf:open" });
    asked.current.add(space);
    post({ type: "inraf:open", space });
    let tries = 0;
    again.current = window.setInterval(() => {
      if (want.current !== space || ++tries > 40) return window.clearInterval(again.current);
      post({ type: "inraf:open", space });
    }, 400);
  };
  useEffect(() => () => window.clearInterval(again.current), []);

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const { type, ...data } = e.data ?? {};
      if (type === "inraf:ready") {
        post({ type: "inraf:load", shop: { ...live.current.shop, info: live.current.info } });
        if (live.current.openSpace) goTo(live.current.openSpace);
      }
      if (type === "inraf:space-opened") {
        const { space } = data as { space: SpaceId };
        const ours = asked.current.delete(space);
        if (ours && want.current !== space) { if (!want.current) post({ type: "inraf:open" }); return; }
        if (!ours) tapped.current = space;
        want.current = null;
        window.clearInterval(again.current);
        live.current.onSpaceOpened?.(space);
      }
      if (type === "inraf:request") live.current.onRequest?.(data as SpaceRequest);
      if (type === "inraf:spaces") live.current.onSpacesChange?.(data as SpacesChange);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);

  useEffect(() => { post({ type: "inraf:lang", lang }); }, [lang]);
  useEffect(() => {
    const there = slim && !!openSpace && tapped.current === openSpace; // the person tapped it, so the camera is on its way
    tapped.current = null;
    if (there) return;
    if (openSpace) goTo(openSpace); else if (slim) goTo(undefined);
  }, [openSpace, openAgain, slim]);

  const facts = JSON.stringify(info);
  useEffect(() => { post({ type: "inraf:info", info: live.current.info }); }, [facts]);

  const spaces = JSON.stringify([shop.name, shop.names, shop.spaces]);
  useEffect(() => {
    if (!slim) return;
    const all = Object.entries(live.current.shop.spaces);
    post({
      type: "inraf:update",
      name: live.current.shop.name,
      names: live.current.shop.names,
      shut: Object.fromEntries(all.filter(([, v]) => !v.forRent).map(([k]) => [k, 1])),
      rent: Object.fromEntries(all.filter(([, v]) => v.rent).map(([k, v]) => [k, v.rent])),
      units: Object.fromEntries(all.filter(([, v]) => (v.units ?? 1) > 1).map(([k, v]) => [k, v.units])),
    });
  }, [slim, spaces]);

  return (
    <iframe
      ref={frame}
      key={shop.id + role + shop.country}
      title={shop.name}
      src={`/walkin/index.html?embed=1&role=${role}&lang=${firstLang.current}${slim ? "&slim=1" : ""}${startInside ? "&start=inside" : ""}`}
      className={className}
      style={{ width: "100%", ...(slim ? { aspectRatio: "8 / 5" } : { height: "min(78vh, 760px)", minHeight: 560 }), border: 0, borderRadius: 28, display: "block", background: "#16302a" }}
    />
  );
}
