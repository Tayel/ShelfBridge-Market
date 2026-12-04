import { Link } from "wouter";
import { ArrowRight, CalendarClock, Camera, Handshake, Heart, KeyRound, MapPin, ScrollText } from "lucide-react";
import { Card, Empty, Pill } from "@/components/kit";
import { ShelfQr } from "@/components/qr";
import { countryName } from "@/lib/data";
import { awaitingVersion, contractStatus, executedVersion } from "@/lib/selectors";
import { usd, type useStore } from "@/lib/store";
import { daysUntil, fmtDate } from "@/lib/util";
import type { Contract } from "@/lib/types";
import { offerNeeded } from "@/lib/ops";
import { t } from "@/i18n";

/**
 * "My Retail Opportunities" in the token holder's portal: saved stores, offers in negotiation, contracts waiting
 * for signatures, signed shelves with their shelf ID and QR code, and renewals coming up.
 */
export function MyOpportunities({ st, holderId }: { st: ReturnType<typeof useStore>; holderId: string }) {
  const mine = st.contracts.filter((c) => c.holderId === holderId);
  const negotiating = mine.filter((c) => contractStatus(c) === "awaiting" && c.versions.length === 1 && (c.offers?.length ?? 0) > 0 && !c.versions[0].holderSig && !c.versions[0].ownerSig);
  const pending = mine.filter((c) => contractStatus(c) === "awaiting" && !negotiating.includes(c));
  const active = mine.filter((c) => contractStatus(c) === "active");
  const renewals = active.filter((c) => daysUntil(executedVersion(c)!.snapshot.terms.end) <= 30);
  const saved = st.shops.filter((s) => st.saved.includes(s.id));
  const shopOf = (c: Contract) => st.shops.find((s) => s.id === c.shopId);
  const terms = (c: Contract) => { const tr = (awaitingVersion(c) ?? executedVersion(c) ?? c.versions[0]).snapshot.terms; return c.model === "consignment" ? t("Consignment · {pct}% commission", { pct: tr.salesSharePct }) : t("{amount}/mo", { amount: usd(tr.monthlyRent) }); };

  const Section = ({ icon: Icon, title, count, children }: { icon: typeof Heart; title: string; count: number; children: React.ReactNode }) => (
    <section>
      <h2 className="font-display flex items-center gap-2 text-xl font-bold"><Icon className="h-5 w-5 text-primary" />{title} <span className="text-sm font-normal text-muted-foreground">{count}</span></h2>
      <div className="mt-3 space-y-2">{children}</div>
    </section>
  );
  const Row = ({ c, right }: { c: Contract; right: React.ReactNode }) => {
    const s = shopOf(c); const v = awaitingVersion(c) ?? executedVersion(c) ?? c.versions[0];
    return (
      <Link href={`/contracts/${c.id}`} className="flex flex-wrap items-center gap-3 rounded-3xl border border-border p-4 hover:border-primary/40" data-testid={`opp-contract-${c.id}`}>
        <div className="min-w-0 flex-1"><p className="font-medium">{s?.name ?? v.snapshot.store.name} · {v.snapshot.shelf.label}</p><p className="text-xs text-muted-foreground"><MapPin className="me-0.5 inline h-3 w-3" />{v.snapshot.store.city}, {t(countryName(v.snapshot.store.country))} · {c.ref} · {terms(c)} · {t("{count} months", { count: v.snapshot.terms.months })}</p></div>
        {right}
      </Link>
    );
  };

  return (
    <div className="mx-auto mt-4 max-w-4xl space-y-8" data-testid="my-opportunities">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2rem] bg-muted/60 p-5">
        <div><p className="font-display text-xl font-bold">{t("My retail opportunities")}</p><p className="text-sm text-muted-foreground">{t("Everything from discovering a shelf to selling on it, in one place.")}</p></div>
        <Link href="/start?as=holder" className="inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground" data-testid="link-discover">{t("Explore opportunities")} <ArrowRight className="h-4 w-4" /></Link>
      </div>

      <Section icon={Handshake} title={t("Offers in negotiation")} count={negotiating.length}>
        {negotiating.length === 0 ? <Empty title={t("No open offers")} text={t("Propose your own rent or a consignment deal from any store page.")} /> : negotiating.map((c) => {
          const last = c.offers!.at(-1)!;
          return <Row key={c.id} c={c} right={<Pill tone={last.by === "owner" ? "warn" : "mute"}>{last.by === "owner" ? t("Owner replied: your move") : t("Waiting for the owner")}</Pill>} />;
        })}
      </Section>

      <Section icon={ScrollText} title={t("Contracts waiting for signatures")} count={pending.length}>
        {pending.length === 0 ? <Empty title={t("Nothing waiting")} /> : pending.map((c) => {
          const v = awaitingVersion(c)!;
          return <Row key={c.id} c={c} right={<Pill tone="warn">{offerNeeded(v) ? t("Owner's offer to come") : !v.adminApproval ? t("InRaf check") : !v.holderSig ? t("Offer to accept") : t("Ready")}</Pill>} />;
        })}
      </Section>

      <Section icon={KeyRound} title={t("My rented shelves")} count={active.length}>
        {active.length === 0 ? <Empty title={t("No signed shelves yet")} /> : active.map((c) => {
          const v = executedVersion(c)!; const s = shopOf(c);
          return (
            <Card key={c.id} testId={`opp-shelf-${c.id}`}>
              <div className="flex flex-wrap items-start gap-5">
                <ShelfQr tokenId={c.tokenId} label={c.tokenId} size={96} download={false} />
                <div className="min-w-0 flex-1 space-y-1 text-sm">
                  <p className="font-display text-lg font-bold">{s?.name ?? v.snapshot.store.name}</p>
                  <p className="text-muted-foreground">{v.snapshot.store.address}, {t(countryName(v.snapshot.store.country))}</p>
                  <p><b>{t("Shelf ID")}</b> <span className="font-mono" data-testid="text-shelf-id">{c.tokenId}</span> · {v.snapshot.shelf.label} · {t("{w}×{h}×{d} cm", { w: v.snapshot.shelf.spec.widthCm, h: v.snapshot.shelf.spec.heightCm, d: v.snapshot.shelf.spec.depthCm })}</p>
                  <p><b>{t("Contract")}</b> {c.ref} v{v.v} · {fmtDate(v.snapshot.terms.start)} → {fmtDate(v.snapshot.terms.end)} · {terms(c)}</p>
                  <p className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Camera className="h-3.5 w-3.5" />{t("Live shelf camera: coming soon where the store allows it.")}</p>
                  <div className="flex flex-wrap gap-3 pt-1 text-sm font-semibold text-primary">
                    <Link href={`/shelf/${c.tokenId}`} className="underline">{t("Products and stock")}</Link>
                    <Link href={`/contracts/${c.id}`} className="underline">{t("Contract and payments")}</Link>
                    <Link href={`/catalog/${c.tokenId}`} className="underline">{t("Shoppers' QR page")}</Link>
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </Section>

      <Section icon={CalendarClock} title={t("Renewals coming up")} count={renewals.length}>
        {renewals.length === 0 ? <Empty title={t("No contract ends in the next 30 days")} /> : renewals.map((c) => <Row key={c.id} c={c} right={<Pill tone="warn">{t("Ends {date}", { date: fmtDate(executedVersion(c)!.snapshot.terms.end) })}</Pill>} />)}
      </Section>

      <Section icon={Heart} title={t("Saved stores")} count={saved.length}>
        {saved.length === 0 ? <Empty title={t("No saved stores")} text={t("Tap the heart on a store to keep it here.")} /> : saved.map((s) => (
          <Link key={s.id} href={`/explore/${s.id}`} className="flex items-center gap-3 rounded-3xl border border-border p-4 hover:border-primary/40" data-testid={`opp-saved-${s.id}`}>
            <div className="min-w-0 flex-1"><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{s.city}, {t(countryName(s.country))}</p></div>
            <ArrowRight className="h-4 w-4 text-primary" />
          </Link>
        ))}
      </Section>
    </div>
  );
}
