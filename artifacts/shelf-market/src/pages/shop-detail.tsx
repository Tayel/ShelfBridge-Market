import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearch } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import {
  BadgeCheck, Clock, Flag, Gem, MapPin, MessageSquare, Ruler, Share2, ShieldCheck, Sparkles, Star, Users, Zap,
  Eye,
} from "lucide-react";
import { Shell, PrimaryButton, GhostButton } from "@/components/shell";
import { IsoFloor } from "@/components/iso-floor";
import { ShelfArt } from "@/components/shelf-art";
import { PhotoGallery } from "@/components/photos";
import { Card, ErrorNote, Field, Modal, Notice, Pill, inputCls } from "@/components/kit";
import { ListingBadges, SaveHeart, priceText } from "@/components/listing-bits";
import {
  CANCELLATION, CATEGORIES, PREMIUM_TOKEN_NOTE, PRICING_LABEL, RESTRICTIONS, SHELF_TYPES, businessOf, categoryLabel, countryName, featureLabel,
} from "@/lib/data";
import { SUB_SCORES, isFavourite, ratingOf, reviewsOf } from "@/lib/reviews";
import { LIVE, apiRequest, isMine, slotsOf, takenSlots, useSession, useStore, eur } from "@/lib/store";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import { FeePreviewRow } from "@/components/service-fee";
import { useToast } from "@/hooks/use-toast";
import { holderOf, rentOf } from "@/lib/ops";
import { addMonths, fmtDate, round2, today } from "@/lib/util";
import type { Shop } from "@/lib/types";
import { useFeature } from "@/hooks/use-feature";
import { getLocale, intlTag, msg, t, tj, tm } from "@/i18n";
import { ApplicationFields, certificatePicturesOf, picturesOf, shrinkPicture } from "@/components/application-fields";
import { ShopPicture, SpaceList, groupName } from "@/components/walkin-bits";
import { ShopWalkIn, type Lang, type SpaceRequest } from "@/walkin/ShopWalkIn";
import type { SpaceId } from "@/walkin/spaces";
import { useSetParams } from "@/hooks/use-url-param";
import { clearChosen, readChosen, saveChosen, type ProductLine } from "@/lib/chosen";
import { placeOf } from "@/lib/opportunities";
import { allSlots, freeCount, isListed, unitAt } from "@/lib/units";
import { eurFromLocal, groupsOf, styleOf, walkInOf } from "@/lib/walkin-shop";
import { WALKIN } from "@/lib/walkin-on";
import { rentalsIn3d, shopFacts, walkInInfo } from "@/lib/trust-facts";
import { FactList } from "@/components/trust-bits";
import { shopRecord } from "@/lib/trust";
import { leastMonths } from "@/lib/ops";

const lower = (s: string) => s.toLocaleLowerCase(intlTag());

/** Messaging: a signed-in maker writes to a real shop (not a sample, not their own). */
function MessageShopButton({ shop }: { shop: Shop }) {
  const messaging = useFeature("messaging");
  const session = useSession();
  const [, go] = useLocation();
  if (!LIVE || !messaging.on || shop.seeded || !shop.ownerUserId || shop.ownerUserId === session.me?.id) return null;
  const to = `/messages?shop=${shop.id}`;
  return <GhostButton className="mt-2" onClick={() => go(session.me ? to : `/signin?next=${encodeURIComponent(to)}`)} data-testid="button-message-shop">{t("Message the shop")}</GhostButton>;
}

/** Short, data-backed reasons this shelf stands out. */
function highlights(shop: Shop) {
  const L = shop.listing;
  const r = ratingOf(shop);
  const out: { icon: typeof Star; title: string; text: string }[] = [];
  const type = SHELF_TYPES.find((x) => x.id === L.shelfType);
  if (type) out.push({ icon: Sparkles, title: t("{type} shelf", { type: t(type.label) }), text: t(type.hint) + "." });
  if (r) {
    const best = SUB_SCORES.map((s) => ({ ...s, v: r.subs[s.id] })).sort((a, b) => b.v - a.v)[0];
    const fives = reviewsOf(shop.id).filter((x) => x.scores[best.id] === 5).length;
    out.push({ icon: Star, title: t("Strong on {score}", { score: lower(t(best.label)) }), text: t("{pct}% of renters gave {score} 5 stars.", { pct: Math.round((fives / r.count) * 100), score: lower(t(best.label)) }) });
  }
  if (L.footTraffic >= 350) out.push({ icon: Users, title: t("Busy shop"), text: t("About {count} shoppers a day, as declared by the owner.", { count: L.footTraffic }) });
  if (L.features.includes("restock")) out.push({ icon: BadgeCheck, title: t("Restocks for you"), text: t("Leave a back-up box and the shop refills your shelf.") });
  if (L.instantBook) out.push({ icon: Zap, title: t("Instant book"), text: t("The owner agreed to the standard terms up front, so only the platform check and your signature remain.") });
  return out.slice(0, 3);
}

export default function ShopDetail() {
  const { id } = useParams<{ id: string }>();
  const params = new URLSearchParams(useSearch());
  const st = useStore();
  const { holderId: YOU_HOLDER, me: account, live } = useSession();
  const [, go] = useLocation();
  const { toast } = useToast();
  const shop = st.shops.find((s) => s.id === id);
  const [brick, setBrick] = useState<number | null>(null);
  const [tier, setTier] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [report, setReport] = useState(false);
  const [reason, setReason] = useState("");
  const [start, setStart] = useState(() => { const q = params.get("start"); return q && q >= today() ? q : today(); });
  const [months, setMonths] = useState(() => Number(params.get("months")) || 0);
  const [model, setModel] = useState<"rental" | "consignment">("rental");
  const [offering, setOffering] = useState(false);
  const [offerRent, setOfferRent] = useState(0);
  const [sharePct, setSharePct] = useState(0);
  const [offerNote, setOfferNote] = useState("");
  const { act, error, pending } = useAct();
  // What the maker filled in so far, kept on this device through sign-in and a change of language.
  const [brand, setBrand] = useState("");
  const [typed, setAbout] = useState<{ registration?: string; restock: string }>({ restock: "" });
  // The business number they gave before is filled in for them; it stays theirs to change.
  const myNumber = st.holders.find((h) => h.id === YOU_HOLDER)?.registration ?? "";
  const about = { ...typed, registration: typed.registration ?? (/^(DEMO|—)/.test(myNumber) ? "" : myNumber) };
  const [products, setProducts] = useState<ProductLine[]>([]);
  const [see, setSee] = useState<{ space?: SpaceId; n: number }>({ n: 0 });
  const picture = useRef<HTMLDivElement>(null);
  const booking = useRef<HTMLDivElement>(null);
  const setParams = useSetParams();
  const walking = WALKIN && params.get("walk") === "1";
  const wantsForm = WALKIN && params.get("apply") === "1";
  useEffect(() => {
    if (!WALKIN || !shop) return;
    const c = readChosen(shop.id);
    if (!c) return;
    setBrand(c.brand); setProducts(c.products); setAbout({ registration: c.registration || undefined, restock: c.restock ?? "" });
    const i = allSlots(shop).indexOf(c.slot);
    if (i < 0 || takenSlots(st, shop.id).has(c.slot)) return;
    setBrick(shop.bricks[Math.floor(i / shop.tiers)] ?? null); setTier(i % shop.tiers);
    if (wantsForm && isListed(shop)) setConfirm(true);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [shop?.id]);
  const taken = useMemo(() => (shop ? takenSlots(st, shop.id) : new Set<number>()), [st, shop]);

  if (!shop) return (
    <Shell title={t("Not found")} back="/explore">
      <p className="mt-20 text-center text-muted-foreground">{tj("This shop isn't here anymore. {explore}", { explore: <Link href="/explore" className="text-primary underline">{t("Explore")}</Link> })}</p>
    </Shell>
  );

  // Shops set up spot by spot give every unit its own fixed number; older shops simply count their shelves.
  const numbers = allSlots(shop);
  const slot = (bIdx: number, ti: number) => numbers[bIdx * shop.tiers + ti] ?? -1;
  const busy = new Set(shop.bricks.filter((b, bi) => Array.from({ length: shop.tiers }).every((_, ti) => taken.has(slot(bi, ti)))));
  const bi = brick === null ? -1 : shop.bricks.indexOf(brick);
  const B = businessOf(shop.business);
  const T = shop.terms;
  const L = shop.listing;
  const open = isListed(shop);
  const free = freeCount(st, shop);
  const rating = ratingOf(shop);
  const reviews = reviewsOf(shop.id);
  const least = leastMonths(st, shop, YOU_HOLDER);
  const term = Math.max(months || T.months, least);
  const picked = bi >= 0 && tier !== null ? slot(bi, tier) : null;
  const unit = picked === null ? undefined : unitAt(shop, picked);
  const monthly = rentOf(shop, picked ?? undefined);
  const size = unit ? { widthCm: unit.spot.size.w, heightCm: unit.spot.size.h, depthCm: unit.spot.size.d } : shop.shelf;
  const place = placeOf(shop), style = styleOf(shop), spaces = WALKIN ? shop.spaces : undefined;
  const mine = isMine(shop, { live, me: account } as ReturnType<typeof useSession>);
  const nameOf = (n: number) => { const g = shop.spaces && groupsOf(place, shop.spaces, taken).find((x) => x.slots.includes(n)); return g ? groupName(g) : null; };
  const pickedName = picked === null ? null : nameOf(picked);

  /** Choose a unit from the list or the walk-in; the floor plan below shows the same choice. */
  const choose = (n: number, more?: { brand?: string; products?: ProductLine[] }) => {
    const i = numbers.indexOf(n);
    if (i < 0 || taken.has(n)) return;
    setBrick(shop.bricks[Math.floor(i / shop.tiers)]!); setTier(i % shop.tiers);
    if (more?.brand !== undefined) setBrand(more.brand);
    if (more?.products) setProducts(more.products);
    saveChosen({ shopId: shop.id, slot: n, brand: more?.brand ?? brand, ...about, products: more?.products ?? products });
  };
  const edit = (p: { brand?: string; registration?: string; restock?: string; products?: ProductLine[] }) => {
    const next = { registration: p.registration ?? about.registration, restock: p.restock ?? about.restock };
    setAbout(next);
    if (p.brand !== undefined) setBrand(p.brand);
    if (p.products) setProducts(p.products);
    if (picked !== null) saveChosen({ shopId: shop.id, slot: picked, brand: p.brand ?? brand, ...next, products: p.products ?? products });
  };
  const openForm = () => {
    if (WALKIN) { if (picked !== null) saveChosen({ shopId: shop.id, slot: picked, brand, ...about, products }); setParams({ apply: "1" }); }
    setConfirm(true);
  };
  const closeForm = () => { setConfirm(false); if (WALKIN) setParams({ apply: null }); };
  const showSpace = (space: SpaceId) => {
    setSee((x) => ({ space, n: x.n + 1 }));
    if (!walking) setParams({ walk: "1" });
    picture.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  /** "Request this space" inside the walk-in: fill in the form here. Nothing is sent until the maker sends it. */
  const fromWalkIn = async (r: SpaceRequest) => {
    const g = shop.spaces && groupsOf(place, shop.spaces, taken).find((x) => x.space === r.space);
    if (!g?.free.length) return void toast({ title: t("Couldn't do that"), description: tm("This space isn't for rent any more. Pick another."), variant: "destructive" });
    const lines = await Promise.all(r.items.slice(0, 6).map(async (x) => ({ name: x.name.slice(0, 80), price: x.price === "" ? "" : String(eurFromLocal(Number(x.price), style)), image: x.image ? await shrinkPicture(x.image).catch(() => undefined) : undefined })));
    // Asked for without a picture or a brand: keep what the maker may have typed in the form before.
    choose(g.free[0]!, { ...(r.brand.trim() ? { brand: r.brand.slice(0, 60) } : {}), ...(lines.length ? { products: lines } : {}) });
    if (!open) return;
    setParams({ apply: "1" }); setConfirm(true);
  };
  const record = shop.record ?? shopRecord(st, shop);
  const info3d = spaces ? walkInInfo({ shop, place, spots: spaces, record, rentals: rentalsIn3d(st, shop, place, spaces, taken, mine ? "owner" : account?.isAdmin ? "admin" : "holder") }) : undefined;
  const shelfPhoto = shop.photos.find((p) => p.kind === "shelf");
  const rent = round2(monthly * term);
  const tax = round2((rent * T.taxRate) / 100);
  const lengths = [...new Set([least, T.months, 3, 6, 12, 24].filter((m) => m === least || m >= T.months))].sort((a, b) => a - b);
  const banned = CATEGORIES.filter((c) => !shop.categories.includes(c.id));
  const pct = sharePct || L.salesSharePct || 15;
  // Anything other than the listing's own rent is a proposal: the owner has to accept it (no instant booking).
  const proposal = model === "consignment" || (offering && (offerRent || monthly) !== monthly);
  const instant = L.instantBook && !proposal;

  const request = async () => {
    if (bi < 0 || tier === null) return;
    if (WALKIN && products.some((p) => p.image && !p.name.trim())) return void toast({ title: t("Couldn't do that"), description: tm("Give each product a name, or remove it."), variant: "destructive" });
    const offer = model === "consignment" ? { sharePct: pct, note: offerNote } : offering ? { monthlyRent: offerRent || monthly, note: offerNote } : offerNote.trim() ? { note: offerNote } : undefined;
    const r = await act(() => actions.requestContract({ shopId: shop.id, slot: slot(bi, tier), holderId: YOU_HOLDER, start, months: term, model, offer, expectRent: monthly, ...(WALKIN ? { application: { brand, ...about, products: products.map((p) => ({ name: p.name, price: Number(p.price) || undefined, category: p.category, certificate: p.certificate as never })) } } : {}) }), proposal ? t("Offer sent to the store owner") : t("Contract request created"));
    if (!r.ok || !r.id) return;
    for (const [kind, pictures] of WALKIN && LIVE ? [["product", picturesOf(products)], ["certificate", certificatePicturesOf(products)]] as const : []) {
      if (!pictures.length) continue;
      const up = await apiRequest(`/requests/${r.id}/pictures`, { kind, pictures }).catch(() => ({ ok: false }));
      if (!up.ok) toast({ title: t("Your request was sent, but the pictures weren't saved."), description: t("Send them to the shop in a message instead."), variant: "destructive" });
    }
    if (WALKIN) clearChosen();
    go(`/contracts/${r.id}`);
  };
  const share = async () => {
    try { await navigator.clipboard.writeText(window.location.href); toast({ title: t("Link copied") }); }
    catch { toast({ title: t("Couldn't copy the link"), description: window.location.href }); }
  };
  const sendReport = async () => {
    const r = await act(() => actions.reportShop(shop.id, reason), t("Report sent to InRaf"));
    if (r.ok) { setReport(false); setReason(""); }
  };

  return (
    <Shell title={shop.name} back={WALKIN && params.get("from") === "maker" ? "/start?as=holder" : "/explore"}>
      {WALKIN && mine && !open && <div className="mb-5"><Notice tone="warn" testId="notice-not-listed">{shop.closedAt ? t("{name} is closed.", { name: shop.name }) : shop.status === "pending" ? t("Waiting for InRaf to approve it. It is not listed yet, so only you can see it.") : t("This store isn't taking rentals ({status}).", { status: t(shop.status) })}</Notice></div>}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><B.icon className="h-4 w-4" />{t(B.label)} · {shop.city}, {t(countryName(shop.country))}{shop.hours ? ` · ${t("Open {hours}", { hours: shop.hours })}` : ""}</p>
          <h1 className="font-display mt-1 text-4xl font-bold md:text-5xl" data-testid="text-shop-name">{shop.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            {rating ? <span className="inline-flex items-center gap-1"><Star className="h-4 w-4 fill-foreground" /><b>{rating.overall.toFixed(2)}</b> · <a href="#reviews" className="underline">{t("{count} review", { count: rating.count }, "{count} reviews")}</a></span> : <span className="font-semibold text-primary">{t("New listing")}</span>}
            <ListingBadges shop={shop} />
            {!open && <Pill testId="status-shop">{t(shop.status)}</Pill>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {WALKIN && mine && <GhostButton onClick={() => go(`/owner-dashboard/shops/${shop.id}`)} data-testid="button-manage">{t("Manage this shop")}</GhostButton>}
          <GhostButton onClick={share} data-testid="button-share"><Share2 className="h-4 w-4" />{t("Share")}</GhostButton>
          <SaveHeart shopId={shop.id} saved={st.saved.includes(shop.id)} className="h-10 w-10 border border-border" />
        </div>
      </div>

      {spaces && (
        <section className="mt-6" data-testid="section-walkin">
          <div ref={picture} className="scroll-mt-20">
            {walking ? (
              <>
                <ShopWalkIn key={JSON.stringify(spaces) + [...taken].join()} role="renter" lang={getLocale() as Lang} startInside={place !== "street"} openSpace={see.space} openAgain={see.n} onRequest={(r) => void fromWalkIn(r)} info={info3d}
                  shop={walkInOf({ id: shop.id, name: shop.name, place, style, spots: spaces, held: taken, tr: t, taken: t("A maker") })} />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="max-w-2xl text-sm text-muted-foreground">{t("A model shop, not the real one. The list below has the real sizes and rents.")}</p>
                  <GhostButton onClick={() => { setSee({ n: 0 }); setParams({ walk: null }); }} data-testid="button-close-walkin">{t("Close the walk-in")}</GhostButton>
                </div>
              </>
            ) : (
              <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem] bg-muted md:aspect-[2/1] [&_canvas]:h-full [&_canvas]:w-full [&_canvas]:object-cover [&_svg]:h-full [&_svg]:w-full">
                <ShopPicture shop={shop} shape="wide" className="h-full w-full object-cover" />
                <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-x-4 gap-y-2 bg-gradient-to-t from-black/85 via-black/50 to-transparent p-5 pt-24 text-white md:p-7 md:pt-28">
                  <PrimaryButton onClick={() => { setSee({ n: 0 }); setParams({ walk: "1" }); }} data-testid="button-walk">{t("Walk around this shop")}</PrimaryButton>
                  <span className="text-sm">{t("Loads about {mb} MB", { mb: 6 })}</span>
                </div>
              </div>
            )}
          </div>
          <h2 className="font-display mt-10 text-3xl font-bold md:text-4xl" data-testid="heading-spaces" data-count={free}>{t("{count} space to rent", { count: free }, "{count} spaces to rent")}</h2>
          <div className="mt-4"><SpaceList place={place} spots={spaces} held={taken} onSee={showSpace} picked={picked}
            onPick={open ? (n) => { choose(n); window.setTimeout(() => { booking.current?.scrollIntoView({ behavior: "smooth", block: "center" }); booking.current?.focus({ preventScroll: true }); }, 60); } : undefined} /></div>
        </section>
      )}

      <div className="mt-5"><PhotoGallery shop={shop} /></div>

      <p className="mt-4 text-sm text-muted-foreground" data-testid="text-key-facts">
        {t(SHELF_TYPES.find((x) => x.id === L.shelfType)?.label ?? "")} · {!shop.spaces && <>{t("{size} cm", { size: `${shop.shelf.widthCm}×${shop.shelf.heightCm}×${shop.shelf.depthCm}` })} · {t("{count} unit", { count: shop.shelf.capacity }, "{count} units")} · </>} {t("~{count} shoppers/day", { count: L.footTraffic })} · {t("{count} shelf", { count: slotsOf(shop) }, "{count} shelves")}
      </p>

      <div className="mt-6 grid items-center gap-6 md:grid-cols-2">
        <div>
          <IsoFloor width={shop.width} depth={shop.depth} bricks={shop.bricks} busy={busy} highlight={brick} hue={shop.hue} onPick={(i) => { setBrick(i); setTier(null); }} />
          <p className="text-center text-sm text-muted-foreground">{brick === null ? t("Floor plan · tap a raised spot") : t("Now pick a shelf")}</p>
        </div>
        <div className="flex flex-col items-center">
          <AnimatePresence mode="wait">
            {bi >= 0 ? (
              <motion.div key={brick} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="flex w-full max-w-xs flex-col gap-2">
                {Array.from({ length: shop.tiers }).map((_, ti) => {
                  const isTaken = taken.has(slot(bi, ti));
                  return (
                    <button key={ti} disabled={isTaken} onClick={() => setTier(ti)} aria-pressed={tier === ti} data-testid={`button-tier-${ti}`}
                      className={`relative rounded-2xl border-2 p-2 transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-40 ${tier === ti ? "border-primary" : "border-transparent hover:border-primary/30"}`}>
                      <ShelfArt tiers={1} hue={shop.hue} fill={[isTaken ? undefined : null] as (string | null)[]} className="h-14 w-full" />
                      <span className="absolute end-4 top-2 text-xs font-medium text-muted-foreground">{isTaken ? t("Taken") : nameOf(slot(bi, ti)) ?? t("Shelf {n}", { n: ti + 1 })}</span>
                    </button>
                  );
                })}
              </motion.div>
            ) : (
              <motion.div key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <ShelfArt tiers={shop.tiers} hue={shop.hue} className="w-56" />
              </motion.div>
            )}
          </AnimatePresence>
          <p className="mt-4 text-center text-sm text-muted-foreground">{shop.categories.map((c) => t(categoryLabel(c))).join(" · ")}</p>
        </div>
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-10">
          <section className="space-y-4 border-b border-border pb-8" data-testid="section-highlights">
            {highlights(shop).map((h) => (
              <div key={h.title} className="flex gap-4">
                <h.icon className="mt-0.5 h-6 w-6 shrink-0" strokeWidth={1.5} />
                <div><p className="font-semibold">{h.title}</p><p className="text-sm text-muted-foreground">{h.text}</p></div>
              </div>
            ))}
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <Card testId="card-shelf-spec">
              <p className="flex items-center gap-2 font-display text-lg font-bold"><Ruler className="h-4 w-4 text-primary" />{t("Each shelf")}</p>
              <dl className="mt-3 grid grid-cols-2 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">{t("W × H × D")}</dt><dd>{shop.spaces && !unit ? t("Differs by space: pick one to see it") : t("{size} cm", { size: `${size.widthCm} × ${size.heightCm} × ${size.depthCm}` })}</dd>
                {!shop.spaces && <><dt className="text-muted-foreground">{t("Capacity")}</dt><dd>{t("{count} unit", { count: shop.shelf.capacity }, "{count} units")}</dd></>}
                <dt className="text-muted-foreground">{t("Where")}</dt><dd>{shop.floorNote}</dd>
                <dt className="text-muted-foreground">{t("Shop offers")}</dt><dd>{L.features.map((x) => t(featureLabel(x))).join(", ") || t("Shelf space only")}</dd>
              </dl>
            </Card>
            <Card testId="card-area">
              <p className="flex items-center gap-2 font-display text-lg font-bold"><MapPin className="h-4 w-4 text-primary" />{t("The area")}</p>
              <dl className="mt-3 grid grid-cols-2 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">{t("Shoppers/day")}</dt><dd>{L.footTraffic ? t("~{count} (owner-declared)", { count: L.footTraffic }) : t("Not stated yet")}</dd>
                <dt className="text-muted-foreground">{t("Sells well")}</dt><dd>{L.sellsWell || t("Not stated yet")}</dd>
                <dt className="text-muted-foreground">{t("Nearby")}</dt><dd>{L.nearby.join(", ") || "—"}</dd>
                <dt className="text-muted-foreground">{t("Address")}</dt><dd>{shop.address || shop.location}</dd>
              </dl>
            </Card>
          </section>

          <section id="reviews" data-testid="section-reviews">
            {rating ? (
              <>
                <h2 className="font-display flex items-center gap-2 text-2xl font-bold"><Star className="h-5 w-5 fill-foreground" />{rating.overall.toFixed(2)} · {t("{count} review", { count: rating.count }, "{count} reviews")}</h2>
                {isFavourite(shop) && <p className="mt-1 text-sm text-muted-foreground">{t("Maker favourite: one of the best-rated shelves, based on ratings and reviews.")}</p>}
                <div className="mt-5 grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-3">
                  {SUB_SCORES.map((s) => (
                    <div key={s.id} data-testid={`score-${s.id}`}>
                      <div className="flex justify-between text-sm"><span>{t(s.label)}</span><b className="tabular-nums">{rating.subs[s.id].toFixed(1)}</b></div>
                      <div className="mt-1 h-1 rounded-full bg-muted"><div className="h-1 rounded-full bg-foreground" style={{ width: `${(rating.subs[s.id] / 5) * 100}%` }} /></div>
                    </div>
                  ))}
                </div>
                <div className="mt-5 flex flex-wrap gap-2">{rating.tags.map(([tag, c]) => <span key={tag} className="rounded-full border border-border px-3 py-1 text-sm">{tag} <span className="text-muted-foreground">{c}</span></span>)}</div>
                <div className="mt-6 grid gap-6 md:grid-cols-2">
                  {reviews.map((r) => (
                    <div key={r.author + r.at}>
                      <p className="font-semibold">{r.author}</p>
                      <p className="text-xs text-muted-foreground">{t("Rented {count} month", { count: r.months }, "Rented {count} months")} · {fmtDate(r.at)}</p>
                      <p className="mt-2 text-sm">{r.text}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-xs text-muted-foreground">{LIVE ? t("Sample reviews on an example store. Only renters with a completed contract can review.") : t("Sample reviews for the demo. In the real product only renters with a completed contract can review, and shops review renters too.")}</p>
              </>
            ) : (
              <>
                <h2 className="font-display text-2xl font-bold">{record.reviews ? t("{stars} of 5, from {count} review", { stars: record.stars ?? 0, count: record.reviews }, "{stars} of 5, from {count} reviews") : t("No reviews yet")}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{t("Only makers who really rented here can review.")}</p>
              </>
            )}
          </section>

          <section className="rounded-[1.75rem] bg-muted/60 p-6" data-testid="section-owner">
            <h2 className="font-display text-2xl font-bold">{t("Meet the store owner")}</h2>
            <div className="mt-4 grid gap-6 sm:grid-cols-[auto_1fr]">
              <div className="flex flex-col items-center rounded-3xl bg-background p-5 text-center shadow-sm">
                <div className="grid h-16 w-16 place-items-center rounded-full font-display text-2xl font-bold text-white" style={{ background: `hsl(${shop.hue} 45% 45%)` }}>{shop.ownerName.charAt(0)}</div>
                <p className="mt-2 font-semibold">{shop.ownerName}</p>
                <p className="text-xs text-muted-foreground">{t("Hosting since {year}", { year: L.ownerSince })}</p>
              </div>
              <div className="space-y-2 text-sm">
                {shop.seeded && <p className="flex items-center gap-2"><MessageSquare className="h-4 w-4" />{tj("Response rate: {rate}", { rate: <b>{L.responseRate}%</b> })}</p>}
                {shop.seeded && <p className="flex items-center gap-2"><Clock className="h-4 w-4" />{tj("Usually replies within {time}", { time: <b>{t("{count} hour", { count: L.responseHours }, "{count} hours")}</b> })}</p>}
                {shop.registration && <p className="flex items-center gap-2"><BadgeCheck className="h-4 w-4" />{t("Business registration on file: {number}", { number: shop.registration })}</p>}
                <p className="flex items-start gap-2 pt-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />{t("To protect your stock and payments, always pay and agree terms through InRaf, never off-platform.")}</p>
                <MessageShopButton shop={shop} />
              </div>
            </div>
          </section>

          <section data-testid="section-things-to-know">
            <h2 className="font-display text-2xl font-bold">{t("Things to know")}</h2>
            <div className="mt-4 grid gap-6 text-sm md:grid-cols-3">
              <div>
                <p className="font-semibold">{t("Shelf rules")}</p>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  {shop.restrictions.map((r) => { const label = RESTRICTIONS.find((x) => x.id === r)?.label; return <li key={r}>{label ? t(label) : r}</li>; })}
                  <li>{tm(T.display)}</li>
                </ul>
              </div>
              <div>
                <p className="font-semibold">{t("Not accepted here")}</p>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  {banned.length ? banned.map((c) => <li key={c.id}>{t(c.label)}</li>) : <li>{t("Any category the shop's licence allows")}</li>}
                  <li>{t("Expired, recalled or unlabelled goods")}</li>
                </ul>
              </div>
              <div>
                <p className="font-semibold">{t("Cancellation · {policy}", { policy: t(CANCELLATION[L.cancellation].label) })}</p>
                <p className="mt-2 text-muted-foreground">{t(CANCELLATION[L.cancellation].text)}</p>
              </div>
            </div>
            <div className="mt-8 rounded-3xl border border-border p-5" data-testid="card-verification">
              <p className="font-display text-xl font-bold">{t("Check before you rent")}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t("You may be renting in a country you've never visited, so here is what InRaf can confirm today, and what is still coming.")}</p>
              <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{shop.seeded ? t("Sample store: it shows how InRaf works and can't be rented.") : t("Owner approved by InRaf after a business registration check.")}</li>
                <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{shop.photos.some((p) => p.source === "owner") ? t("Photos taken by the owner of the actual shop and shelf.") : t("Stock photos of a similar shop (sample store).")}</li>
                <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{shop.spaces && !unit ? t("The space, its size and its position written into your contract.") : t("Exact shelf, size ({size} cm) and position written into your contract.", { size: `${size.widthCm}×${size.heightCm}×${size.depthCm}` })}</li>
                <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{t("A unique contract number, shelf ID and QR code once both of you sign.")}</li>
                <li className="flex gap-2 text-muted-foreground"><Eye className="mt-0.5 h-4 w-4 shrink-0" />{t("360° views, video walkthroughs and live shelf cameras: coming soon, where the store and local law allow.")}</li>
                <li className="flex gap-2 text-muted-foreground"><Eye className="mt-0.5 h-4 w-4 shrink-0" />{t("Escrow for rent and deposits: coming with real payments.")}</li>
              </ul>
            </div>
            {WALKIN && !shop.seeded && <div className="mt-8" data-testid="section-shop-facts"><h2 className="font-display mb-4 text-2xl font-bold">{t("About this shop")}</h2><FactList facts={shopFacts(shop, record)} /></div>}
            {(!live || shop.registration) && <p className="mt-6 text-xs text-muted-foreground">{live ? t("Registration: {number}", { number: shop.registration }) : t("Registration: {number} (demo value)", { number: shop.registration })}</p>}
            <button onClick={() => setReport(true)} className="mt-2 inline-flex items-center gap-1.5 text-sm underline" data-testid="button-report"><Flag className="h-3.5 w-3.5" />{t("Report this listing")}</button>
          </section>
        </div>

        <aside ref={booking} tabIndex={-1} aria-label={t("Request a contract")} className="outline-none lg:sticky lg:top-20 lg:self-start">
          <Card className="shadow-[0_20px_50px_-30px_rgba(60,40,20,.45)]" testId="card-booking">
            {free > 0 && free <= 2 && <p className="mb-3 flex items-center gap-1.5 rounded-2xl bg-accent px-3 py-2 text-sm text-accent-foreground" data-testid="text-rare"><Gem className="h-4 w-4" />{t("Rare find: only {count} shelf left here.", { count: free }, "Rare find: only {count} shelves left here.")}</p>}
            {shelfPhoto && (
              <div className="mb-4 flex items-center gap-3">
                <img src={shelfPhoto.url} alt={t("The shelf you'd rent")} referrerPolicy="no-referrer" className="h-14 w-20 rounded-xl object-cover" />
                <p className="text-xs text-muted-foreground">{shelfPhoto.source === "stock" ? t("The shelf you'd rent (stock photo, sample store)") : t("The shelf you'd rent, photographed by the owner")}</p>
              </div>
            )}
            <p className="font-display text-2xl font-bold" data-testid="text-price">{unit && L.pricing === "fixed" ? t("{amount} a month", { amount: eur(monthly) }) : priceText(shop)}</p>
            <p className="text-sm text-muted-foreground">{L.pricing !== "fixed" ? t("{pricing}: the shop keeps {pct}% of each sale before your payout", { pricing: t(PRICING_LABEL[L.pricing]), pct: L.salesSharePct }) : t(PRICING_LABEL[L.pricing])}</p>
            <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("How you work with this store")}>
              {([["rental", msg("Rent the shelf"), msg("Model A · monthly rent")], ["consignment", msg("Consignment"), msg("Model B · store sells for a commission")]] as const).map(([k, l, h]) => (
                <button key={k} type="button" role="radio" aria-checked={model === k} onClick={() => setModel(k)} data-testid={`model-${k}`}
                  className={`rounded-2xl border-2 p-3 text-start transition ${model === k ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}>
                  <span className="block text-sm font-semibold">{t(l)}</span><span className="block text-[11px] text-muted-foreground">{t(h)}</span>
                </button>
              ))}
            </div>
            {model === "rental" ? (
              <div className="mt-3 rounded-2xl bg-muted/50 p-3 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={offering} onChange={(e) => { setOffering(e.target.checked); if (!offerRent) setOfferRent(monthly); }} data-testid="check-offer" />{t("Propose a different monthly rent")}</label>
                {offering && <label className="mt-2 flex items-center gap-2"><span className="text-muted-foreground">{t("EUR / month")}</span><input type="number" min={1} value={offerRent || ""} onChange={(e) => setOfferRent(Math.max(0, Number(e.target.value)))} className="w-28 rounded-xl border border-input bg-background px-3 py-1.5" data-testid="input-offer-rent" /></label>}
              </div>
            ) : (
              <div className="mt-3 rounded-2xl bg-muted/50 p-3 text-sm">
                <label className="flex items-center gap-2"><span className="text-muted-foreground">{t("Store's commission per sale")}</span><input type="number" min={1} max={50} value={pct} onChange={(e) => setSharePct(Math.min(50, Math.max(1, Number(e.target.value))))} className="w-20 rounded-xl border border-input bg-background px-3 py-1.5" data-testid="input-share-pct" />%</label>
                <p className="mt-1 text-[11px] text-muted-foreground">{t("No rent. The store sells your products and keeps this share of each sale; you keep ownership of unsold stock.")}</p>
              </div>
            )}
            <div className="mt-4 grid grid-cols-2 overflow-hidden rounded-2xl border border-border">
              <label className="flex flex-col border-e border-border px-3 py-2">
                <span className="text-[10px] font-bold uppercase">{t("Start")}</span>
                <input type="date" min={today()} value={start} onChange={(e) => setStart(e.target.value)} className="bg-transparent text-sm outline-none" data-testid="input-start" />
              </label>
              <label className="flex flex-col px-3 py-2">
                <span className="text-[10px] font-bold uppercase">{t("Length")}</span>
                <select value={term} onChange={(e) => setMonths(Number(e.target.value))} className="bg-transparent text-sm outline-none" data-testid="select-term">
                  {lengths.map((m) => <option key={m} value={m}>{m === least ? t("{count} month (min)", { count: m }, "{count} months (min)") : t("{count} month", { count: m }, "{count} months")}</option>)}
                </select>
              </label>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{t("Ends {date}", { date: start ? fmtDate(addMonths(start, term)) : "—" })} · {pickedName ? t("{space} picked", { space: pickedName }) : tier !== null ? t("Shelf {n} picked", { n: tier + 1 }) : spaces ? t("Choose a space from the list") : t("Pick a shelf on the floor plan")}</p>
            <PrimaryButton className="mt-4 w-full" disabled={tier === null || !open} onClick={openForm} data-testid="button-rent">
              {instant && <Zap className="h-4 w-4" />}{proposal ? t("Send my offer") : instant ? t("Book this shelf") : t("Request this shelf")}
            </PrimaryButton>
            <p className="mt-2 text-center text-xs text-muted-foreground">{t("You won't be charged yet")}</p>
            {L.access === "premium" && <div className="mt-3"><Notice tone="info" testId="notice-premium">{t(PREMIUM_TOKEN_NOTE)}</Notice></div>}
            <dl className="mt-4 space-y-1.5 text-sm" data-testid="price-breakdown">
              {model === "consignment" ? (
                <>
                  <div className="flex justify-between gap-2"><dt>{t("Rent")}</dt><dd>{t("None")}</dd></div>
                  <div className="flex justify-between gap-2"><dt>{t("Store's commission")}</dt><dd>{t("{pct}% of each sale", { pct })}</dd></div>
                  {T.deposit > 0 && <div className="flex justify-between gap-2"><dt>{t("Deposit, returned at the end")}</dt><dd>{eur(T.deposit)}</dd></div>}
                  <div className="flex justify-between gap-2 border-t border-border pt-2 font-semibold"><dt>{t("Paid up front")}</dt><dd data-testid="text-term-total">{eur(T.deposit)}</dd></div>
                  <FeePreviewRow st={st} holderId={YOU_HOLDER} rent={0} />
                </>
              ) : (() => {
                const m = offering ? (offerRent || monthly) : monthly, r = round2(m * term), tx = round2((r * T.taxRate) / 100);
                return (
                  <>
                    {m > 0 && <div className="flex justify-between gap-2"><dt>{offering ? t("{amount} × {count} month (your offer)", { amount: eur(m), count: term }, "{amount} × {count} months (your offer)") : t("{amount} × {count} month", { amount: eur(m), count: term }, "{amount} × {count} months")}</dt><dd>{eur(r)}</dd></div>}
                    {m > 0 && <div className="flex justify-between gap-2"><dt>{t("Tax ({pct}%, illustrative)", { pct: T.taxRate })}</dt><dd>{eur(tx)}</dd></div>}
                    {T.deposit > 0 && <div className="flex justify-between gap-2"><dt>{t("Deposit, returned at the end")}</dt><dd>{eur(T.deposit)}</dd></div>}
                    {L.pricing !== "fixed" && <div className="flex justify-between gap-2 text-muted-foreground"><dt>{t("Share of sales")}</dt><dd>{t("{pct}% per sale", { pct: L.salesSharePct })}</dd></div>}
                    <div className="flex justify-between gap-2 border-t border-border pt-2 font-semibold"><dt>{L.pricing === "share" ? t("Paid up front") : t("Total over the term")}</dt><dd data-testid="text-term-total">{eur(round2(r + tx + T.deposit))}</dd></div>
                    <FeePreviewRow st={st} holderId={YOU_HOLDER} rent={m} />
                  </>
                );
              })()}
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">{model === "consignment" ? t("No rent invoices: the store keeps its commission from each sale before your payout.") : monthly > 0 ? t("Rent is invoiced monthly once the platform approves and both sides sign.") : t("No rent invoices: the shop's share is taken from each sale.")} {t("Cancellation: {policy}.", { policy: lower(t(CANCELLATION[L.cancellation].label)) })} {t("InRaf's service fee is paid to InRaf, separately from the rent, and the offer shows it before you accept.")}</p>
            {!open && <p className="mt-2 text-sm text-muted-foreground">{t("This store isn't taking rentals ({status}).", { status: t(shop.status) })}</p>}
          </Card>
        </aside>
      </div>

      <Modal open={confirm} onClose={closeForm} title={proposal ? t("Send your offer") : instant ? t("Book this shelf") : t("Request a contract")}>
        <p className="text-sm text-muted-foreground">
          {tj(pickedName ? "{space} at {shop}, as {who}." : "Shelf {n} at {shop}, as {who}.", { who: <b>{live ? (account ? account.name || account.email : t("you (you'll sign in next)")) : holderOf(st, YOU_HOLDER).name}</b> }, { n: tier !== null ? tier + 1 : "", shop: shop.name, space: pickedName ?? "" })}{" "}
          {proposal ? t("The owner can accept your offer by signing, or reply with a counter-offer. Nothing is active until the platform approves and both of you sign.") : instant ? t("This shop uses Instant book, so the owner's agreement is recorded straight away. The platform check and your signature are still needed.") : t("Nothing is active until the platform approves and both of you sign.")}
        </p>
        <div className="mt-4 space-y-1 text-sm">
          <p>{fmtDate(start)} → {fmtDate(addMonths(start, term))} · {t("{count} month", { count: term }, "{count} months")}</p>
          <p>{model === "consignment" ? t("Consignment: no rent, {pct}% commission to the store on each sale", { pct }) : offering ? t("Your offer: {amount} a month (listed {listed})", { amount: eur(offerRent || monthly), listed: eur(monthly) }) : unit && L.pricing === "fixed" ? t("{amount} a month", { amount: eur(monthly) }) : priceText(shop)}{T.deposit ? ` · ${t("{amount} deposit", { amount: eur(T.deposit) })}` : ""}</p>
          {WALKIN && <div className="pt-3"><ApplicationFields brand={brand} {...about} products={products} onChange={edit} /></div>}
          <label className="mt-3 block"><span className="text-xs text-muted-foreground">{t("Message to the owner (optional)")}</span>
            <textarea value={offerNote} onChange={(e) => setOfferNote(e.target.value.slice(0, 500))} rows={2} className={inputCls} placeholder={t("What you'll sell, when you can stock it, any questions")} data-testid="input-offer-note" /></label>
          <ErrorNote error={error} />
        </div>
        <div className="mt-6 flex flex-col gap-2">
          <PrimaryButton disabled={pending} onClick={request} data-testid="button-confirm-rent">{proposal ? t("Send offer") : instant ? t("Book and continue to contract") : t("Create contract request")}</PrimaryButton>
          <GhostButton onClick={closeForm} data-testid="button-cancel-rent">{t("Cancel")}</GhostButton>
        </div>
      </Modal>

      <Modal open={report} onClose={() => setReport(false)} title={t("Report this listing")}>
        <Field label={t("What's wrong?")} hint={t("Goes to the InRaf team, who review every report.")}>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={inputCls} placeholder={t("e.g. photos don't match the shop, asked to pay off-platform")} data-testid="input-report-reason" />
        </Field>
        <div className="mt-3"><ErrorNote error={error} /></div>
        <div className="mt-5 flex flex-col gap-2">
          <PrimaryButton disabled={pending} onClick={sendReport} data-testid="button-send-report">{t("Send report")}</PrimaryButton>
          <GhostButton onClick={() => setReport(false)}>{t("Cancel")}</GhostButton>
        </div>
      </Modal>
    </Shell>
  );
}
