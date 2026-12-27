/** Building blocks shared by the public pages: sections, plan cards, the two calculators, questions and closing calls. */
import { useEffect, useId, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { ArrowRight, Check, ChevronDown, type LucideIcon } from "lucide-react";
import { useStore } from "@/lib/store";
import { pricingOf } from "@/lib/pricing";
import { PLANS, PLAN_IDS, PLAN_TRIAL_DAYS, planPrice } from "@/lib/plans";
import { makerEstimate, planLabelOf, shopEstimate } from "@/lib/calculators";
import { eur, eurShort } from "@/lib/util";
import { faqItems, type FaqSide } from "@/lib/faq";
import { metaFor } from "@/lib/seo";
import type { PlatformPricing } from "@/lib/types";
import { t, tj } from "@/i18n";

/** Keeps the description and canonical address in step with the page (the title comes from Shell). */
export function usePageMeta(path?: string) {
  const [loc] = useLocation();
  const m = metaFor(path ?? loc);
  useEffect(() => {
    if (!m) return;
    const d = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const before = d?.content;
    if (d) d.content = t(m.description);
    return () => { if (d && before !== undefined) d.content = before; };
  }, [m]);
  return m;
}

export function Section({ id, eyebrow, title, intro, children, tint, center }: { id?: string; eyebrow?: string; title: string; intro?: ReactNode; children: ReactNode; tint?: boolean; center?: boolean }) {
  return (
    <section id={id} className={`mt-20 scroll-mt-24 md:mt-28 ${tint ? "rounded-[2.5rem] bg-muted/60 px-5 py-12 md:px-12 md:py-16" : ""}`} data-testid={id ? `section-${id}` : undefined}>
      <div className={center ? "mx-auto max-w-3xl text-center" : "max-w-2xl"}>
        {eyebrow && <p className="text-sm font-semibold text-primary">{eyebrow}</p>}
        <h2 className="font-display mt-1.5 text-balance text-3xl font-bold leading-[1.08] md:text-[2.75rem]">{title}</h2>
        {intro && <p className="mt-4 text-pretty text-lg text-muted-foreground">{intro}</p>}
      </div>
      <div className="mt-8 md:mt-10">{children}</div>
    </section>
  );
}

const CTA = "inline-flex items-center justify-center gap-2 rounded-full px-7 py-3.5 font-semibold transition active:scale-[.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30";
export function CtaLink({ href, children, tone = "solid", testId }: { href: string; children: ReactNode; tone?: "solid" | "outline" | "light"; testId?: string }) {
  const c = tone === "solid" ? "bg-primary text-primary-foreground hover:-translate-y-0.5" : tone === "light" ? "bg-background text-foreground hover:-translate-y-0.5" : "border border-foreground/20 hover:border-foreground/50";
  return <Link href={href} className={`${CTA} ${c}`} data-testid={testId}>{children}</Link>;
}

export function Ticks({ items }: { items: string[] }) {
  return <ul className="space-y-3">{items.map((x) => <li key={x} className="flex gap-3"><Check className="mt-1 h-4 w-4 shrink-0 text-primary" strokeWidth={3} aria-hidden /><span>{x}</span></li>)}</ul>;
}

export function Steps({ items }: { items: { icon: LucideIcon; title: string; text: string }[] }) {
  return (
    <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="list-steps">
      {items.map((s, i) => (
        <li key={s.title} className="rounded-[1.75rem] border border-border p-6">
          <div className="flex items-center justify-between"><s.icon className="h-9 w-9 text-primary" strokeWidth={1.5} aria-hidden /><span className="font-display text-3xl font-extrabold tabular-nums text-primary/30">{i + 1}</span></div>
          <h3 className="font-display mt-4 text-xl font-bold">{s.title}</h3>
          <p className="mt-1.5 text-muted-foreground">{s.text}</p>
        </li>
      ))}
    </ol>
  );
}

// ---------- pricing ----------
/** The three shop plans side by side. They differ only in how many rentals run at once. */
export function PlanCards({ p }: { p: PlatformPricing }) {
  return (
    <div className="grid gap-4 md:grid-cols-3" data-testid="list-plans">
      {PLAN_IDS.map((id) => {
        const x = PLANS[id];
        return (
          <div key={id} className="rounded-[1.75rem] border border-border bg-background p-6" data-testid={`plan-${id}`}>
            <h3 className="font-display text-xl font-bold">{t(x.name)}</h3>
            <p className="text-sm text-muted-foreground">{t(x.fits)}</p>
            <p className="mt-4"><span className="font-display text-4xl font-extrabold tabular-nums">{eurShort(planPrice(p, id))}</span> <span className="text-muted-foreground">{t("a month")}</span></p>
            <p className="mt-3 font-semibold">{x.maxRentals === null ? t("Unlimited rentals at once") : t("Up to {count} rental at once", { count: x.maxRentals }, "Up to {count} rentals at once")}</p>
          </div>
        );
      })}
    </div>
  );
}
export function PlanNotes() {
  return (
    <div className="mt-6 grid gap-6 md:grid-cols-2">
      <Ticks items={[t("Every plan has the same tools: listing, applications, agreements, stock, sales records and reports"), t("The first {count} days with a rental are free", { count: PLAN_TRIAL_DAYS })]} />
      <Ticks items={[t("No bill in a month without a rental"), t("Change plan at any time; each shop address has its own plan")]} />
    </div>
  );
}

export function MakerPrice({ p }: { p: PlatformPricing }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-[1.75rem] border border-border bg-background p-6">
        <h3 className="font-display text-xl font-bold">{t("Before a rental")}</h3>
        <p className="mt-3 font-display text-4xl font-extrabold">{t("Free")}</p>
        <p className="mt-3 text-muted-foreground">{t("Create a profile, browse every shop, apply and negotiate.")}</p>
      </div>
      <div className="rounded-[1.75rem] border border-border bg-background p-6" data-testid="card-maker-fee">
        <h3 className="font-display text-xl font-bold">{t("While you rent a shelf")}</h3>
        <p className="mt-3"><span className="font-display text-4xl font-extrabold">{t("{pct}% of the rent", { pct: p.feePct })}</span></p>
        <p className="mt-3 text-muted-foreground">{t("Paid to InRaf each month, at least {min}. A {rent} shelf adds {fee}.", { min: eurShort(p.minMonthly), rent: eurShort(55), fee: eur(makerEstimate({ price: 0, cost: 0, rent: 55, units: 0 }, p).fee) })}{p.firstContractFree ? ` ${t("Your first rental has no fee.")}` : ""}</p>
      </div>
    </div>
  );
}

// ---------- calculators ----------
function NumberInput({ label, value, set, min = 0, max, step = 1, prefix, suffix, testId }: { label: string; value: number; set: (n: number) => void; min?: number; max: number; step?: number; prefix?: string; suffix?: string; testId: string }) {
  const id = useId();
  const [text, setText] = useState(String(value));
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="mt-1.5 flex items-center rounded-2xl border border-input bg-background px-4 focus-within:ring-4 focus-within:ring-ring/20" dir="ltr">
        {prefix && <span className="text-muted-foreground">{prefix}</span>}
        <input id={id} type="number" inputMode="decimal" min={min} max={max} step={step} value={text} data-testid={testId}
          onChange={(e) => { setText(e.target.value); const n = Number(e.target.value); set(Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min); }}
          onBlur={() => setText(String(value))}
          className="w-full min-w-0 bg-transparent px-1.5 py-3 text-lg font-semibold tabular-nums outline-none" />
        {suffix && <span className="text-muted-foreground">{suffix}</span>}
      </div>
    </div>
  );
}
function Line({ label, value, strong, sub, testId }: { label: ReactNode; value: string; strong?: boolean; sub?: string; testId?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2.5 ${strong ? "border-t border-foreground/20 pt-4" : ""}`}>
      <dt className={strong ? "font-semibold" : ""}>{label}{sub && <span className="block text-sm text-muted-foreground">{sub}</span>}</dt>
      <dd dir="ltr" className={`shrink-0 tabular-nums ${strong ? "font-display text-3xl font-extrabold" : "font-semibold"}`} data-testid={testId}>{value}</dd>
    </div>
  );
}
const CALC = "grid overflow-hidden rounded-[2rem] border border-border md:grid-cols-[1fr_1.1fr]";

export function ShopCalculator() {
  const p = pricingOf(useStore());
  const [spaces, setSpaces] = useState(4); const [rent, setRent] = useState(55); const [occ, setOcc] = useState(75);
  const e = shopEstimate({ spaces, rent, occupancyPct: occ }, p);
  return (
    <div className={CALC} data-testid="calculator-shop">
      <div className="space-y-5 bg-background p-6 md:p-8">
        <NumberInput label={t("Shelves you could rent out")} value={spaces} set={setSpaces} min={0} max={50} testId="calc-spaces" />
        <NumberInput label={t("Average rent per shelf, a month")} value={rent} set={setRent} min={0} max={1000} prefix="€" testId="calc-rent" />
        <NumberInput label={t("How many you expect to be rented")} value={occ} set={setOcc} min={0} max={100} step={5} suffix="%" testId="calc-occupancy" />
      </div>
      <div className="bg-secondary p-6 text-secondary-foreground md:p-8" aria-live="polite">
        <dl>
          <Line label={t("Rent from makers")} sub={t("{count} shelf rented", { count: e.rented }, "{count} shelves rented")} value={eur(e.gross)} testId="calc-gross" />
          <Line label={t("InRaf plan")} sub={e.plan ? t(planLabelOf(e.plan)) : t("Nothing rented, nothing to pay")} value={e.planCost ? `−${eur(e.planCost)}` : eur(0)} testId="calc-plan" />
          <Line strong label={t("Left for you each month")} value={eur(e.net)} testId="calc-net" />
        </dl>
        <p className="mt-4 text-sm">{e.net < 0
          ? t("At these numbers the plan costs more than the rent. Raise the price or rent out one more shelf.")
          : t("An estimate from your own numbers, before tax. It isn't a promise: rent depends on makers choosing your shop. The first {days} days are free of the plan.", { days: PLAN_TRIAL_DAYS })}</p>
      </div>
    </div>
  );
}

export function MakerCalculator() {
  const p = pricingOf(useStore());
  const [price, setPrice] = useState(18); const [cost, setCost] = useState(6); const [rent, setRent] = useState(55); const [units, setUnits] = useState(12); const [share, setShare] = useState(0);
  const e = makerEstimate({ price, cost, rent, units, sharePct: share }, p);
  return (
    <div className={CALC} data-testid="calculator-maker">
      <div className="grid content-start gap-5 bg-background p-6 sm:grid-cols-2 md:p-8">
        <NumberInput label={t("Selling price")} value={price} set={setPrice} max={5000} step={0.5} prefix="€" testId="calc-price" />
        <NumberInput label={t("Cost to make one")} value={cost} set={setCost} max={5000} step={0.5} prefix="€" testId="calc-cost" />
        <NumberInput label={t("Shelf rent, a month")} value={rent} set={setRent} max={1000} prefix="€" testId="calc-maker-rent" />
        <NumberInput label={t("Products sold, a month")} value={units} set={setUnits} max={5000} testId="calc-units" />
        <div className="sm:col-span-2"><NumberInput label={t("Shop's share of each sale, if you agreed one")} value={share} set={setShare} max={50} suffix="%" testId="calc-share" /></div>
      </div>
      <div className="bg-secondary p-6 text-secondary-foreground md:p-8" aria-live="polite">
        <dl>
          <Line label={t("Sales")} value={eur(e.revenue)} testId="calc-revenue" />
          <Line label={t("Cost of the products")} value={`−${eur(e.productCosts)}`} />
          <Line label={t("Shelf rent")} value={`−${eur(e.rent)}`} />
          {e.shopShare > 0 && <Line label={t("Shop's share")} value={`−${eur(e.shopShare)}`} />}
          <Line label={t("InRaf placement fee")} value={`−${eur(e.fee)}`} testId="calc-fee" />
          <Line strong label={e.profit < 0 ? t("Loss each month") : t("Profit each month")} value={eur(e.profit)} testId="calc-profit" />
        </dl>
        <p className="mt-3 font-semibold" data-testid="calc-breakeven">{e.breakEven === null
          ? t("At this price each sale loses money, so no number of sales covers the shelf.")
          : t("You cover your costs from {count} sale a month.", { count: e.breakEven }, "You cover your costs from {count} sales a month.")}</p>
        <p className="mt-2 text-sm">{t("An estimate from your own numbers, before tax and your own time. Sales are never guaranteed.")}</p>
      </div>
    </div>
  );
}

// ---------- questions and closing call ----------
export function FaqList({ side, ids }: { side?: FaqSide; ids?: string[] }) {
  const items = faqItems(pricingOf(useStore())).filter((x) => (ids ? ids.includes(x.id) : !side || x.side === side || (side !== "both" && x.side === "both")));
  return (
    <div className="divide-y divide-border border-y border-border" data-testid="list-faq">
      {items.map((x) => (
        <details key={x.id} className="group" data-testid={`faq-${x.id}`}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 [&::-webkit-details-marker]:hidden">{x.q}<ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition group-open:rotate-180" aria-hidden /></summary>
          <p className="max-w-3xl pb-6 text-muted-foreground">{x.a}</p>
        </details>
      ))}
    </div>
  );
}

export function FinalCall({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section className="mt-24 rounded-[2.5rem] bg-foreground px-6 py-14 text-background md:px-14 md:py-20" data-testid="section-final">
      <h2 className="font-display max-w-2xl text-balance text-4xl font-bold leading-[1.05] md:text-5xl">{title}</h2>
      <p className="mt-4 max-w-xl text-lg opacity-80">{text}</p>
      <div className="mt-8 flex flex-wrap gap-3">{children}</div>
    </section>
  );
}

/** Shown wherever the marketplace would list shops or makers that don't exist yet. */
export function LaunchNote({ side }: { side: "shop" | "maker" }) {
  return (
    <div className="rounded-[2rem] bg-accent p-7 text-accent-foreground md:p-10" data-testid={`card-launch-${side}`}>
      <p className="font-display text-2xl font-bold">{side === "shop" ? t("No shops are listed yet. We're signing the first ones in Lisbon.") : t("No makers have published a profile yet.")}</p>
      <p className="mt-2 max-w-2xl">{tj("We'd rather show you an empty page than invented listings. {link} and we'll write to you when there is something to see.", { link: <Link href={`/join?as=${side === "shop" ? "maker" : "shop"}`} className="font-semibold underline">{t("Tell us what you're looking for")}</Link> })}</p>
      <Link href={`/join?as=${side}`} className="mt-5 inline-flex items-center gap-2 font-semibold underline underline-offset-4">{side === "shop" ? t("I have a shop") : t("I make things")} <ArrowRight className="h-4 w-4" /></Link>
    </div>
  );
}
