import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Lock, Mail, Minus, Plus, Save, Smartphone, Zap } from "lucide-react";
import { Shell, PrimaryButton, GhostButton, Tile, StepDots } from "@/components/shell";
import { IsoFloor } from "@/components/iso-floor";
import { ShelfArt } from "@/components/shelf-art";
import { PhotoUploader, coverOf, photosComplete } from "@/components/photos";
import {
  BUSINESSES, COUNTRIES, CATEGORIES, CANCELLATION, FEATURES, PRICING_LABEL, RESTRICTIONS, SHELF_TYPES,
  businessOf, countryName, categoryLabel, shelfTypeLabel, localApprox } from "@/lib/data";
import { LIVE, eur, useSession } from "@/lib/store";
import { actions } from "@/lib/actions";
import { useAct } from "@/hooks/use-act";
import { useToast } from "@/hooks/use-toast";
import { ErrorNote, inputCls } from "@/components/kit";
import { useProduct } from "@/components/product-bits";
import { PRODUCT_JOURNEY } from "@/lib/data";
import type { CancellationPolicy, PricingModel, ShelfType, ShopPhoto } from "@/lib/types";
import { t, tm, msg } from "@/i18n";

const PHASES = [msg("Tell us about your shop"), msg("Make it stand out"), msg("Finish up and publish")];
const STEPS: { title: string; phase: number }[] = [
  { title: msg("What do you run?"), phase: 0 },
  { title: msg("Which country?"), phase: 0 },
  { title: msg("Where is it?"), phase: 0 },
  { title: msg("How big is it?"), phase: 0 },
  { title: msg("Tap spots for shelves"), phase: 0 },
  { title: msg("What kind of shelf?"), phase: 1 },
  { title: msg("Who walks past?"), phase: 1 },
  { title: msg("Show makers your shop"), phase: 1 },
  { title: msg("What can go on them?"), phase: 1 },
  { title: msg("Shelves and price"), phase: 2 },
  { title: msg("How do you charge?"), phase: 2 },
  { title: msg("Ready to publish"), phase: 2 },
];

const DRAFT_KEY = "inraf-owner-draft";

interface Form {
  business: string; country: string; city: string; location: string; name: string;
  width: number; depth: number; bricks: number[]; tiers: number; price: number;
  cats: string[]; rules: string[];
  shelfType: ShelfType; features: string[]; footTraffic: number; sellsWell: string;
  pricing: PricingModel; salesSharePct: number; months: number; instantBook: boolean; cancellation: CancellationPolicy;
  photos: ShopPhoto[];
}
const BLANK: Form = {
  business: "", country: "", city: "", location: "", name: "", width: 4, depth: 4, bricks: [], tiers: 3, price: 30,
  cats: ["food", "craft"], rules: [], shelfType: "eye-level", features: [], footTraffic: 150, sellsWell: "",
  pricing: "fixed", salesSharePct: 10, months: 3, instantBook: false, cancellation: "moderate",
  photos: [],
};

function readDraft(): { form: Form; step: number } | null {
  try { const raw = localStorage.getItem(DRAFT_KEY); if (!raw) return null; const d = JSON.parse(raw); return { form: { ...BLANK, ...d.form }, step: Number(d.step) || 0 }; }
  catch { return null; }
}

function Stepper({ value, set, min, max, label, prefix = "", step = 1 }: { value: number; set: (n: number) => void; min: number; max: number; label: string; prefix?: string; step?: number }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="text-sm text-muted-foreground">{t(label)}</span>
      <div className="flex items-center gap-4">
        <button type="button" aria-label={t("Decrease {what}", { what: t(label) })} data-testid={`button-dec-${label}`} onClick={() => set(Math.max(min, value - step))} className="grid h-11 w-11 place-items-center rounded-full border border-border transition hover:bg-muted active:scale-90"><Minus className="h-4 w-4" /></button>
        <span className="font-display w-24 text-center text-4xl font-bold tabular-nums">{prefix}{value}</span>
        <button type="button" aria-label={t("Increase {what}", { what: t(label) })} data-testid={`button-inc-${label}`} onClick={() => set(Math.min(max, value + step))} className="grid h-11 w-11 place-items-center rounded-full border border-border transition hover:bg-muted active:scale-90"><Plus className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

const chipCls = (on: boolean) => `rounded-full border px-4 py-2 text-sm transition active:scale-95 ${on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/40"}`;

/** On the live site, owners sign in before they start, so the shop they describe is saved to their account and nothing
 *  is lost if the sign-in email opens on another phone or browser. */
export default function Owner() {
  const session = useSession();
  if (session.live && !session.me) return <SignInFirst />;
  return <OwnerForm />;
}

function SignInFirst() {
  const [, go] = useLocation();
  const product = useProduct();
  const next = `/owner${product ? `?product=${product}` : ""}`;
  return (
    <Shell title={t("List your shop")} back={product ? `/host?product=${product}` : "/host"}>
      <div className="mx-auto mt-6 max-w-lg rounded-[2rem] border border-border p-8 text-center" data-testid="owner-signin-first">
        <h1 className="font-display text-3xl font-bold">{t("First, sign in with your email")}</h1>
        <p className="mt-2 text-muted-foreground">{t("It takes a minute and there's no password. Then describe your shop in about 10 minutes.")}</p>
        <ul className="mx-auto mt-6 max-w-sm space-y-3 text-start text-sm">
          <li className="flex gap-3"><Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{t("We email you a one-time link. New here? The same link creates your account.")}</li>
          <li className="flex gap-3"><Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{t("Once you submit, your shop is saved to your account and you can manage it from any phone or computer.")}</li>
          <li className="flex gap-3"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{t("Your business registration is seen by you, the InRaf team and makers who ask for a shelf. You can choose to show it to everyone.")}</li>
        </ul>
        <PrimaryButton className="mt-8 w-full" onClick={() => go(`/signin?next=${encodeURIComponent(next)}`)} data-testid="button-owner-signin">{t("Sign in to start")} <ArrowRight className="h-4 w-4" /></PrimaryButton>
      </div>
    </Shell>
  );
}

function OwnerForm() {
  const [, go] = useLocation();
  const { toast } = useToast();
  const product = useProduct();
  const back = product ? `/host?product=${product}` : "/host";
  const [initial] = useState(readDraft);
  const [step, setStep] = useState(initial?.step ?? 0);
  const [f, setForm] = useState<Form>(initial?.form ?? BLANK);
  const set = (p: Partial<Form>) => setForm((x) => ({ ...x, ...p }));
  const hue = 12;
  const { act, error } = useAct();

  // Keep a draft as the owner goes, so "Save & exit" (or closing the tab) loses nothing.
  useEffect(() => {
    if (f === BLANK && step === 0) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ form: f, step })); } catch { /* storage unavailable */ }
  }, [f, step]);

  useEffect(() => {
    if (initial) toast({ title: t("Picked up your draft"), description: t("Continue where you left off, or start over at the bottom.") });
  }, [initial, toast]);

  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const shareOk = f.pricing === "fixed" || (f.salesSharePct > 0 && f.salesSharePct <= 50);
  const valid = [!!f.business, !!f.country, f.city.trim() && f.name.trim() && f.location.trim(), true, f.bricks.length > 0, true, f.footTraffic > 0, photosComplete(f.photos), f.cats.length > 0, f.price > 0, shareOk, true][step];
  const resize = (w: number, d: number) => set({ width: w, depth: d, bricks: [] });
  const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ } };

  const publish = async () => {
    const r = await act(() => actions.createShop({
      name: f.name.trim(), country: f.country, city: f.city.trim(), location: f.location.trim(), business: f.business,
      width: f.width, depth: f.depth, bricks: f.bricks, tiers: f.tiers, price: f.price, categories: f.cats, restrictions: f.rules, hue, venue: product === "flying" ? "airport" : undefined,
      months: f.months, photos: f.photos,
      listing: {
        shelfType: f.shelfType, features: f.features, footTraffic: f.footTraffic, sellsWell: f.sellsWell.trim(),
        pricing: f.pricing, salesSharePct: f.pricing === "fixed" ? 0 : f.salesSharePct, instantBook: f.instantBook, cancellation: f.cancellation,
      },
    }), LIVE ? t("Submitted for InRaf approval") : t("Submitted for platform approval (simulated)"));
    if (r.ok && r.id) { clearDraft(); go(`/owner-dashboard/shops/${r.id}?new=1`); }
  };
  const saveExit = () => { toast({ title: t("Draft saved"), description: t("Open “List a new shop” to carry on.") }); go(back); };
  const startOver = () => { clearDraft(); setForm(BLANK); setStep(0); };

  const B = businessOf(f.business);
  const body = [
    <div key="0" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {BUSINESSES.map((b) => (
        <Tile key={b.code} selected={f.business === b.code} onClick={() => { set({ business: b.code }); setStep(1); }} testId={`tile-business-${b.code}`}>
          <b.icon className="h-9 w-9 text-primary" strokeWidth={1.5} />
          <span className="font-medium">{t(b.label)}</span>
        </Tile>
      ))}
    </div>,
    <div key="1" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {COUNTRIES.map((c) => (
        <Tile key={c.code} selected={f.country === c.code} onClick={() => { set({ country: c.code }); setStep(2); }} testId={`tile-country-${c.code}`}>
          <span className="font-display text-3xl font-bold text-primary/80">{c.code}</span>
          <span className="font-medium">{t(c.name)}</span>
        </Tile>
      ))}
    </div>,
    <div key="2" className="mx-auto flex max-w-sm flex-col gap-3">
      {([[msg("Shop name"), "name", "shop-name"], [msg("City"), "city", "city"], [msg("Street"), "location", "street"]] as const).map(([l, k, id]) => (
        <input key={id} aria-label={t(l)} placeholder={t(l)} value={f[k]} data-testid={`input-${id}`}
          onChange={(e) => set({ [k]: e.target.value } as Partial<Form>)}
          className="rounded-2xl border border-input bg-background px-5 py-4 text-lg outline-none transition focus:border-primary focus:ring-4 focus:ring-ring/20" />
      ))}
    </div>,
    <div key="3" className="flex flex-col items-center gap-6">
      <div className="flex gap-10">
        <Stepper label={msg("Width (m)")} value={f.width} set={(w) => resize(w, f.depth)} min={2} max={7} />
        <Stepper label={msg("Depth (m)")} value={f.depth} set={(d) => resize(f.width, d)} min={2} max={7} />
      </div>
      <IsoFloor width={f.width} depth={f.depth} bricks={[]} hue={hue} />
    </div>,
    <div key="4" className="flex flex-col items-center">
      <IsoFloor width={f.width} depth={f.depth} bricks={f.bricks} onToggle={(i) => set({ bricks: toggle(f.bricks, i) })} hue={hue} />
      <p className="text-sm text-muted-foreground" data-testid="text-brick-count">{t("{count} spot raised", { count: f.bricks.length }, "{count} spots raised")}</p>
    </div>,
    <div key="5" className="mx-auto max-w-2xl space-y-8">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {SHELF_TYPES.map((x) => (
          <Tile key={x.id} selected={f.shelfType === x.id} onClick={() => set({ shelfType: x.id })} testId={`tile-type-${x.id}`}>
            <span className="font-medium">{t(x.label)}</span>
            <span className="text-xs text-muted-foreground">{t(x.hint)}</span>
          </Tile>
        ))}
      </div>
      <div>
        <p className="text-center text-sm text-muted-foreground">{t("What does your shop offer renters?")}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {FEATURES.map((x) => <button key={x.id} onClick={() => set({ features: toggle(f.features, x.id) })} aria-pressed={f.features.includes(x.id)} data-testid={`chip-feature-${x.id}`} className={chipCls(f.features.includes(x.id))}>{t(x.label)}</button>)}
        </div>
      </div>
    </div>,
    <div key="6" className="mx-auto flex max-w-md flex-col items-center gap-6">
      <Stepper label={msg("Shoppers a day (your best guess)")} value={f.footTraffic} set={(n) => set({ footTraffic: n })} min={10} max={3000} step={10} />
      <input aria-label={t("What sells well here")} placeholder={t("What sells well here? e.g. snacks, gifts, skincare")} value={f.sellsWell} onChange={(e) => set({ sellsWell: e.target.value })} className={inputCls} data-testid="input-sells-well" />
      <p className="text-center text-xs text-muted-foreground">{t("Makers use this to decide. In the real product, figures can be backed by till or door-counter data.")}</p>
    </div>,
    <div key="photos" className="mx-auto max-w-2xl">
      <p className="mb-5 text-center text-muted-foreground">{t("Makers only rent what they can see. Add a clear photo of the shelf itself and one of the shop front.")}</p>
      <PhotoUploader photos={f.photos} onChange={(photos) => set({ photos })} />
    </div>,
    <div key="7" className="mx-auto max-w-xl space-y-6">
      <div className="flex flex-wrap justify-center gap-2">
        {CATEGORIES.map((c) => <button key={c.id} onClick={() => set({ cats: toggle(f.cats, c.id) })} aria-pressed={f.cats.includes(c.id)} data-testid={`chip-cat-${c.id}`} className={chipCls(f.cats.includes(c.id))}>{t(c.label)}</button>)}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {RESTRICTIONS.map((r) => (
          <button key={r.id} onClick={() => set({ rules: toggle(f.rules, r.id) })} aria-pressed={f.rules.includes(r.id)} data-testid={`chip-rule-${r.id}`}
            className={`rounded-full border px-4 py-2 text-sm transition active:scale-95 ${f.rules.includes(r.id) ? "border-secondary-foreground bg-secondary text-secondary-foreground" : "border-dashed border-border text-muted-foreground"}`}>{t(r.label)}</button>
        ))}
      </div>
    </div>,
    <div key="8" className="flex flex-col items-center gap-8 md:flex-row md:justify-center">
      <ShelfArt tiers={f.tiers} hue={hue} fill={Array(f.tiers).fill(null)} className="w-48" />
      <div className="flex flex-col gap-6">
        <Stepper label={msg("Shelves per spot")} value={f.tiers} set={(n) => set({ tiers: n })} min={1} max={5} />
        <Stepper label={msg("EUR / month")} value={f.price} set={(n) => set({ price: n })} min={5} max={250} prefix="€" />
        {localApprox(f.price, f.country) && <p className="-mt-3 text-center text-sm font-semibold text-muted-foreground" data-testid="text-price-local">{t("{amount} per shelf a month", { amount: localApprox(f.price, f.country) })}</p>}
        <p className="text-center text-sm text-muted-foreground">{t("{count} shelf to rent", { count: f.bricks.length * f.tiers }, "{count} shelves to rent")}</p>
      </div>
    </div>,
    <div key="9" className="mx-auto max-w-2xl space-y-8">
      <div className="grid gap-3 sm:grid-cols-3">
        {(Object.keys(PRICING_LABEL) as PricingModel[]).map((k) => (
          <Tile key={k} selected={f.pricing === k} onClick={() => set({ pricing: k })} testId={`tile-pricing-${k}`}>
            <span className="font-medium">{t(PRICING_LABEL[k])}</span>
            <span className="text-xs text-muted-foreground">{k === "fixed" ? t("{amount}/mo", { amount: eur(f.price) }) : k === "share" ? t("A cut of each sale") : t("{amount}/mo + a cut", { amount: eur(f.price) })}</span>
          </Tile>
        ))}
      </div>
      {f.pricing === "share" && <p className="text-center text-sm text-muted-foreground">{t("No monthly rent. You earn only your share, taken from each sale before the maker is paid.")}</p>}
      {f.pricing !== "fixed" && <div className="flex justify-center"><Stepper label={msg("Share of each sale (%)")} value={f.salesSharePct} set={(n) => set({ salesSharePct: n })} min={1} max={50} /></div>}
      <div className="flex justify-center"><Stepper label={msg("Minimum term (months)")} value={f.months} set={(n) => set({ months: n })} min={1} max={24} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <button onClick={() => set({ instantBook: !f.instantBook })} aria-pressed={f.instantBook} data-testid="toggle-instant"
          className={`flex items-start gap-3 rounded-3xl border-2 p-4 text-start transition ${f.instantBook ? "border-primary bg-primary/5" : "border-border"}`}>
          <Zap className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <span><b>{f.instantBook ? t("Instant book on") : t("Instant book off")}</b><br /><span className="text-sm text-muted-foreground">{t("Agree to the standard terms now, so makers don't wait for your signature.")}</span></span>
        </button>
        <label className="flex flex-col gap-1 rounded-3xl border-2 border-border p-4">
          <b>{t("Cancellation")}</b>
          <select value={f.cancellation} onChange={(e) => set({ cancellation: e.target.value as CancellationPolicy })} className="bg-transparent outline-none" data-testid="select-cancellation">
            {(Object.keys(CANCELLATION) as CancellationPolicy[]).map((k) => <option key={k} value={k}>{t(CANCELLATION[k].label)}</option>)}
          </select>
          <span className="text-xs text-muted-foreground">{t(CANCELLATION[f.cancellation].text)}</span>
        </label>
      </div>
    </div>,
    <div key="10" className="mx-auto flex max-w-md flex-col items-center rounded-[2rem] border border-border p-8 text-center">
      <B.icon className="h-10 w-10 text-primary" strokeWidth={1.5} />
      <h3 className="font-display mt-3 text-3xl font-bold" data-testid="text-review-name">{f.name}</h3>
      <p className="text-muted-foreground">{f.city}, {t(countryName(f.country))} · {t(B.label)}</p>
      {coverOf(f.photos)
        ? <img src={coverOf(f.photos)!.url} alt={t("Your shelf")} className="my-4 aspect-[4/3] w-full rounded-2xl object-cover" data-testid="img-review-cover" />
        : <ShelfArt tiers={f.tiers} hue={hue} className="my-4 w-40" />}
      <p className="text-xs text-muted-foreground">{t("{count} photo", { count: f.photos.length }, "{count} photos")}</p>
      <p className="font-display text-2xl font-bold">{t("{count} shelf", { count: f.bricks.length * f.tiers }, "{count} shelves")} · {f.pricing === "share" ? t("{pct}% of sales", { pct: f.salesSharePct }) : <>{eur(f.price)}<span className="text-base font-normal text-muted-foreground">{t("/mo")}</span></>}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t(PRICING_LABEL[f.pricing])}{f.pricing !== "fixed" ? ` (${f.salesSharePct}%)` : ""} · {t("min {count} mo", { count: f.months })} · {f.instantBook ? t("Instant book") : t("Request to book")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t(shelfTypeLabel(f.shelfType))} · {t("~{count} shoppers/day", { count: f.footTraffic })}</p>
      <p className="mt-2 text-sm text-muted-foreground">{f.cats.map((c) => t(categoryLabel(c))).join(" · ")}</p>
    </div>,
  ][step];

  const phase = STEPS[step].phase;
  return (
    <Shell title={product ? t("List your shop · {product}", { product: t(PRODUCT_JOURNEY[product].title) }) : t("List your shop")} back={back}>
      {product && <p className="mx-auto mb-4 w-fit rounded-full bg-primary/10 px-4 py-1.5 text-center text-sm font-semibold text-primary" data-testid="owner-product">{product === "flying" ? t("Listing an airport shop for About to Fly Inside") : t("Listing a neighbourhood shop for About to Expire")}</p>}
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex gap-2 text-xs font-semibold" aria-label={t("Phases")}>
          {PHASES.map((p, i) => <span key={p} className={`rounded-full px-3 py-1 ${i === phase ? "bg-foreground text-background" : i < phase ? "bg-muted text-foreground" : "text-muted-foreground"}`}>{i + 1}. {t(p)}</span>)}
        </div>
        <StepDots step={step} total={STEPS.length} />
        <h1 className="font-display text-4xl font-bold md:text-5xl">{t(STEPS[step].title)}</h1>
      </div>
      <div className="mt-10">
        <AnimatePresence mode="wait">
          <motion.div key={step} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.25 }}>
            {body}
          </motion.div>
        </AnimatePresence>
      </div>
      {step === STEPS.length - 1 && <div className="mx-auto mt-6 max-w-md space-y-2"><ErrorNote error={error ? tm(error) : null} /><p className="text-center text-xs text-muted-foreground">{LIVE ? t("Next you'll add your business registration, shelf dimensions, capacity and rental terms. The InRaf team reviews every store before it goes live, and you'll see the decision in your notifications.") : t("Next you'll add registration (demo value), shelf dimensions, capacity and rental terms. Stores go live after simulated admin approval.")}</p></div>}
      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        {step > 0 && <GhostButton onClick={() => setStep(step - 1)} data-testid="button-prev"><ArrowLeft className="h-4 w-4" /> {t("Back")}</GhostButton>}
        {step < STEPS.length - 1 ? (
          step > 1 && <PrimaryButton disabled={!valid} onClick={() => setStep(step + 1)} data-testid="button-next">{t("Continue")} <ArrowRight className="h-4 w-4" /></PrimaryButton>
        ) : (
          <PrimaryButton onClick={publish} data-testid="button-publish"><Check className="h-4 w-4" /> {LIVE ? t("Submit my store") : t("Submit demo store")}</PrimaryButton>
        )}
      </div>
      <div className="mt-6 flex justify-center gap-2">
        {step > 0 && <GhostButton onClick={saveExit} data-testid="button-save-exit"><Save className="h-4 w-4" />{t("Save & exit")}</GhostButton>}
        {initial && <GhostButton onClick={startOver} data-testid="button-start-over">{t("Start over")}</GhostButton>}
      </div>
    </Shell>
  );
}
