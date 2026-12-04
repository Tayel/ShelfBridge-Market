/**
 * Maker brand profiles (Stage 2, switch `makerProfiles`): the editor in the maker portal and the cards used on the
 * public pages. A profile stays private until the maker publishes it and confirms it will be public.
 */
import { useState } from "react";
import { Link } from "wouter";
import { Globe, Instagram, MapPin } from "lucide-react";
import { Card, ErrorNote, Field, Notice, Pill, inputCls } from "@/components/kit";
import { PrimaryButton, GhostButton } from "@/components/shell";
import { compressPhoto } from "@/components/photos";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import { useFeature } from "@/hooks/use-feature";
import { MAKER_KINDS, makerKindLabel, type MakerProfileInput } from "@/lib/marketplace";
import { countryName } from "@/lib/data";
import type { Holder } from "@/lib/types";
import { t, tm } from "@/i18n";

export function MakerLogo({ holder, className = "h-16 w-16" }: { holder: Holder; className?: string }) {
  const p = holder.profile;
  if (p?.logo) return <img src={p.logo} alt={t("{brand} logo", { brand: p.brand })} className={`${className} shrink-0 rounded-2xl object-cover`} />;
  const name = p?.brand || holder.name;
  return <div className={`${className} grid shrink-0 place-items-center rounded-2xl bg-primary/10 font-display text-2xl font-bold text-primary`} aria-hidden>{name.slice(0, 1).toUpperCase()}</div>;
}

export function MakerCard({ holder }: { holder: Holder }) {
  const p = holder.profile!;
  return (
    <Link href={`/makers/${holder.id}`} className="block rounded-[1.75rem] border border-border p-5 transition hover:border-foreground/30" data-testid={`card-maker-${holder.id}`}>
      <div className="flex items-center gap-4">
        <MakerLogo holder={holder} />
        <div className="min-w-0">
          <p className="font-display truncate text-lg font-bold">{p.brand}</p>
          {p.tagline && <p className="truncate text-sm text-muted-foreground">{p.tagline}</p>}
          {(p.city || p.country) && <p className="mt-0.5 text-xs text-muted-foreground"><MapPin className="me-0.5 inline h-3 w-3" />{[p.city, p.country && t(countryName(p.country))].filter(Boolean).join(", ")}</p>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">{p.kinds.slice(0, 4).map((k) => <span key={k} className="rounded-full bg-muted px-2.5 py-0.5 text-xs">{t(makerKindLabel(k))}</span>)}</div>
    </Link>
  );
}

export function MakerLinks({ holder }: { holder: Holder }) {
  const p = holder.profile!;
  return (
    <div className="flex flex-wrap gap-3 text-sm">
      {p.website && <a href={p.website} target="_blank" rel="noreferrer nofollow" className="inline-flex items-center gap-1 underline"><Globe className="h-4 w-4" />{p.website.replace(/^https:\/\//, "")}</a>}
      {p.instagram && <a href={`https://www.instagram.com/${p.instagram}/`} target="_blank" rel="noreferrer nofollow" className="inline-flex items-center gap-1 underline"><Instagram className="h-4 w-4" />@{p.instagram}</a>}
    </div>
  );
}

/** The editor in the maker portal. */
export function ProfileEditor({ holder }: { holder: Holder }) {
  const feature = useFeature("makerProfiles");
  const { act, error, pending } = useAct();
  const p = holder.profile;
  const [f, setF] = useState<MakerProfileInput>({
    brand: p?.brand ?? holder.name, tagline: p?.tagline ?? "", story: p?.story ?? "", kinds: p?.kinds ?? [], customers: p?.customers ?? "",
    city: p?.city ?? "", country: p?.country ?? holder.country ?? "", website: p?.website ?? "", instagram: p?.instagram ?? "", logo: p?.logo,
  });
  const [consent, setConsent] = useState(false);
  const toggle = (k: string) => setF((cur) => ({ ...cur, kinds: cur.kinds.includes(k) ? cur.kinds.filter((x) => x !== k) : [...cur.kinds, k] }));
  if (!feature.on) return null;
  const published = !!p?.published;
  return (
    <Card className="space-y-4" testId="card-brand-profile">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-bold">{t("Brand profile")}</p>
          <p className="text-sm text-muted-foreground">{t("A public page shops can find you by: what you make, your story and who buys from you.")}</p>
        </div>
        <Pill tone={published ? "good" : "mute"} testId="status-profile">{published ? t("published") : p ? t("private draft") : t("not started")}</Pill>
        {published && <Link href={`/makers/${holder.id}`} className="text-sm underline" data-testid="link-my-profile">{t("View public page")}</Link>}
      </div>
      {feature.preview && <Notice tone="info">{t("Preview: maker profiles are switched off for everyone else, so nobody else can see this page yet.")}</Notice>}
      <div className="flex items-center gap-4">
        <MakerLogo holder={{ ...holder, profile: { ...(p ?? { published: false, updatedAt: "", tagline: "", story: "", customers: "", city: "", country: "", kinds: [] }), brand: f.brand, logo: f.logo } }} />
        <label className="cursor-pointer text-sm underline">
          {f.logo ? t("Change logo") : t("Add a logo")}
          <input type="file" accept="image/*" className="sr-only" data-testid="input-logo" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setF({ ...f, logo: await compressPhoto(file, 400, 0.8) }); }} />
        </label>
        {f.logo && <button type="button" className="text-sm text-muted-foreground underline" onClick={() => setF({ ...f, logo: undefined })}>{t("Remove")}</button>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Brand name")}><input maxLength={80} value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} className={inputCls} data-testid="input-brand" /></Field>
        <Field label={t("One line about it")} hint={t("e.g. Hand-painted tiles from Alfama")}><input maxLength={120} value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} className={inputCls} data-testid="input-tagline" /></Field>
        <Field label={t("City")}><input maxLength={60} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} className={inputCls} data-testid="input-profile-city" /></Field>
        <Field label={t("Country code")} hint={t("Two letters, e.g. PT")}><input maxLength={2} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value.toUpperCase() })} className={inputCls} data-testid="input-profile-country" /></Field>
      </div>
      <Field label={t("Your story")} hint={t("What you make, how, and what makes it yours. At least 40 characters to publish.")}><textarea rows={4} maxLength={1500} value={f.story} onChange={(e) => setF({ ...f, story: e.target.value })} className={inputCls} data-testid="input-story" /></Field>
      <div>
        <p className="text-sm font-medium">{t("What you make")} <span className="font-normal text-muted-foreground">{t("(up to 8)")}</span></p>
        <div className="mt-2 flex flex-wrap gap-2">
          {MAKER_KINDS.map((k) => (
            <button key={k.id} type="button" onClick={() => toggle(k.id)} aria-pressed={f.kinds.includes(k.id)} data-testid={`chip-kind-${k.id}`}
              className={`rounded-full border px-3 py-1.5 text-sm transition ${f.kinds.includes(k.id) ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground/30"}`}>{t(k.label)}</button>
          ))}
        </div>
      </div>
      <Field label={t("Who buys from you")} hint={t("e.g. Visitors looking for a gift to take home; locals who cook")}><input maxLength={300} value={f.customers} onChange={(e) => setF({ ...f, customers: e.target.value })} className={inputCls} data-testid="input-customers" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Website")} hint={t("Starts with https://")}><input maxLength={200} value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} className={inputCls} data-testid="input-website" /></Field>
        <Field label={t("Instagram")}><input maxLength={31} value={f.instagram} onChange={(e) => setF({ ...f, instagram: e.target.value })} className={inputCls} placeholder={t("yourbrand")} data-testid="input-instagram" /></Field>
      </div>
      {!published && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" data-testid="checkbox-profile-consent" />
          <span>{t("I understand that publishing makes this page public: anyone can see the brand name, logo, story, city and links. My email isn't shown. I can unpublish it at any time.")}</span>
        </label>
      )}
      <ErrorNote error={error && tm(error)} />
      <div className="flex flex-wrap gap-2">
        <PrimaryButton disabled={pending || (!published && !consent)} onClick={() => act(() => actions.setMakerProfile(f, true, consent), published ? t("Profile updated") : t("Profile published"))} data-testid="button-publish-profile">{published ? t("Save and keep public") : t("Publish")}</PrimaryButton>
        <GhostButton disabled={pending} onClick={() => act(() => actions.setMakerProfile(f, false, false), published ? t("Profile unpublished") : t("Draft saved"))} data-testid="button-save-profile-draft">{published ? t("Unpublish") : t("Save as private draft")}</GhostButton>
      </div>
    </Card>
  );
}
