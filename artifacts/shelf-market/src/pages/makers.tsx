/**
 * Public maker pages (Stage 2, switch `makerProfiles`): /makers lists published brand profiles, /makers/:id shows
 * one brand with its products on sale, the shops it is on, and (for the maker or a shop) shops that take what it makes.
 */
import { isListed } from "@/lib/units";
import { useMemo, useState } from "react";
import { Link, useParams } from "wouter";
import { Shell, PageTitle } from "@/components/shell";
import { Card, Empty, Notice, ProductImage } from "@/components/kit";
import { MakerCard, MakerLinks, MakerLogo } from "@/components/maker-profile";
import { useFeature } from "@/hooks/use-feature";
import { MAKER_KINDS, makerKindLabel, publishedMakers, shopCategoriesOf, shopsForMaker } from "@/lib/marketplace";
import { categoryLabel, countryName } from "@/lib/data";
import { isMine, useSession, useStore, eur } from "@/lib/store";
import { t } from "@/i18n";

function NotYet() {
  return <Shell title={t("Makers")} back="/"><div className="mx-auto mt-16 max-w-md"><Empty title={t("Coming soon")} text={t("Maker brand pages aren't open yet.")} /></div></Shell>;
}

export function Makers() {
  const st = useStore();
  const feature = useFeature("makerProfiles");
  const [kind, setKind] = useState("all");
  const [city, setCity] = useState("all");
  const all = useMemo(() => publishedMakers(st), [st]);
  if (!feature.on) return <NotYet />;
  const cities = [...new Set(all.map((h) => h.profile!.city).filter(Boolean))].sort();
  const shown = all.filter((h) => (kind === "all" || h.profile!.kinds.includes(kind)) && (city === "all" || h.profile!.city === city));
  return (
    <Shell title={t("Makers")} back="/" wide>
      <PageTitle title={t("Makers")} sub={t("Brands looking for shelves in neighbourhood shops. Each page is written by the maker.")} />
      <div className="mx-auto mt-6 max-w-6xl space-y-4">
        {feature.preview && <Notice tone="info">{t("Preview: maker pages are switched off for everyone else.")}</Notice>}
        <div className="flex flex-wrap gap-3">
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="rounded-full border border-border bg-background px-4 py-2 text-sm" aria-label={t("What they make")} data-testid="select-maker-kind">
            <option value="all">{t("Everything they make")}</option>{MAKER_KINDS.map((k) => <option key={k.id} value={k.id}>{t(k.label)}</option>)}
          </select>
          {cities.length > 1 && <select value={city} onChange={(e) => setCity(e.target.value)} className="rounded-full border border-border bg-background px-4 py-2 text-sm" aria-label={t("City")} data-testid="select-maker-city"><option value="all">{t("All cities")}</option>{cities.map((c) => <option key={c}>{c}</option>)}</select>}
          <p className="ms-auto self-center text-sm text-muted-foreground" data-testid="text-maker-count">{t("{count} maker", { count: shown.length }, "{count} makers")}</p>
        </div>
        {shown.length === 0 ? <Empty title={all.length ? t("No maker matches") : t("No published makers yet")} text={all.length ? t("Try another filter.") : t("Makers publish their brand page from their portal.")} /> : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{shown.map((h) => <MakerCard key={h.id} holder={h} />)}</div>
        )}
      </div>
    </Shell>
  );
}

export function MakerPage() {
  const { id } = useParams<{ id: string }>();
  const st = useStore();
  const session = useSession();
  const feature = useFeature("makerProfiles");
  const h = st.holders.find((x) => x.id === id);
  if (!feature.on) return <NotYet />;
  const mine = h?.id === session.holderId;
  if (!h?.profile || (!h.profile.published && !mine)) return <Shell title={t("Maker")} back="/makers"><div className="mx-auto mt-16 max-w-md"><Empty title={t("No maker page here")} text={t("It may have been unpublished.")} /></div></Shell>;
  const p = h.profile;
  const products = st.listings.filter((l) => l.holderId === h.id && l.status === "active");
  const shelves = st.tokens.filter((tk) => tk.holderId === h.id && !tk.released && st.contracts.some((c) => c.id === tk.contractId));
  const atShops = [...new Set(shelves.map((tk) => tk.shopId))].map((sid) => st.shops.find((s) => s.id === sid)).filter((s): s is NonNullable<typeof s> => !!s && isListed(s));
  const ownsAShop = st.shops.some((s) => isMine(s, session));
  const fits = mine || ownsAShop ? shopsForMaker(st, h).filter((s) => !atShops.includes(s)).slice(0, 6) : [];
  return (
    <Shell title={p.brand} back="/makers">
      <div className="mx-auto max-w-3xl space-y-5">
        {!p.published && <Notice tone="warn">{t("Only you can see this page: it isn't published.")}</Notice>}
        {feature.preview && <Notice tone="info">{t("Preview: maker pages are switched off for everyone else.")}</Notice>}
        <div className="flex flex-wrap items-center gap-5" data-testid="maker-header">
          <MakerLogo holder={h} className="h-24 w-24" />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-4xl font-bold">{p.brand}</h1>
            {p.tagline && <p className="mt-1 text-lg text-muted-foreground">{p.tagline}</p>}
            {(p.city || p.country) && <p className="mt-1 text-sm text-muted-foreground">{[p.city, p.country && t(countryName(p.country))].filter(Boolean).join(", ")}</p>}
          </div>
        </div>
        <MakerLinks holder={h} />
        <Card><p className="whitespace-pre-line" data-testid="text-maker-story">{p.story}</p></Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card><p className="text-sm font-medium">{t("What they make")}</p><div className="mt-2 flex flex-wrap gap-1.5">{p.kinds.map((k) => <span key={k} className="rounded-full bg-muted px-2.5 py-0.5 text-sm">{t(makerKindLabel(k))}</span>)}</div>
            <p className="mt-2 text-xs text-muted-foreground">{t("Shop categories: {list}", { list: shopCategoriesOf(p.kinds).map((c) => t(categoryLabel(c))).join(", ") || t("none") })}</p></Card>
          {p.customers && <Card><p className="text-sm font-medium">{t("Who buys from them")}</p><p className="mt-2 text-sm">{p.customers}</p></Card>}
        </div>
        {atShops.length > 0 && (
          <section><h2 className="font-display text-xl font-bold">{t("On shelves at")}</h2>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">{atShops.map((s) => <li key={s.id}><Link href={`/explore/${s.id}`} className="block rounded-2xl border border-border p-3 hover:border-foreground/30">{s.name}<span className="block text-xs text-muted-foreground">{s.city}</span></Link></li>)}</ul>
          </section>
        )}
        {products.length > 0 && (
          <section><h2 className="font-display text-xl font-bold">{t("Products on sale")}</h2>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">{products.slice(0, 12).map((l) => (
              <li key={l.id} className="flex items-center gap-3 rounded-2xl border border-border p-3"><ProductImage color={l.color} url={l.imageUrl} name={l.name} className="h-12 w-12" /><span className="min-w-0 flex-1 truncate">{l.name}</span><span className="text-sm">{eur(l.retail)}</span></li>
            ))}</ul>
          </section>
        )}
        {fits.length > 0 && (
          <section data-testid="maker-fits"><h2 className="font-display text-xl font-bold">{mine ? t("Shops that take what you make") : t("Shops that take what they make")}</h2>
            <p className="text-sm text-muted-foreground">{p.city ? t("Approved shops whose categories match, {city} first. A match, not a promise of sales.", { city: p.city }) : t("Approved shops whose categories match. A match, not a promise of sales.")}</p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">{fits.map((s) => <li key={s.id}><Link href={`/explore/${s.id}`} className="block rounded-2xl border border-border p-3 hover:border-foreground/30">{s.name}<span className="block text-xs text-muted-foreground">{s.city} · {s.categories.map((c) => t(categoryLabel(c))).join(", ")}</span></Link></li>)}</ul>
          </section>
        )}
      </div>
    </Shell>
  );
}
