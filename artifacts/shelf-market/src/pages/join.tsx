import { useState } from "react";
import { Link, useSearch } from "wouter";
import { Shell, PrimaryButton } from "@/components/shell";
import { ErrorNote, Notice, inputCls } from "@/components/kit";
import { CtaLink, usePageMeta } from "@/components/marketing";
import { LIVE, apiRequest } from "@/lib/store";
import { t, tj, tm, msg } from "@/i18n";

export const LEAD_SOURCE_LABEL: Record<string, string> = { visit: msg("Someone from InRaf visited me"), friend: msg("A friend or another shop"), social: msg("Social media"), search: msg("Online search"), market: msg("A market or fair"), association: msg("An association or community"), other: msg("Somewhere else") };

/** A short form for people who want to talk before they open an account. */
export default function Join() {
  usePageMeta("/join");
  const as = new URLSearchParams(useSearch()).get("as");
  const [side, setSide] = useState<"shop" | "maker">(as === "maker" ? "maker" : "shop");
  const [f, setF] = useState({ name: "", email: "", business: "", area: "", details: "", heard: "", website: "" });
  const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false); const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { const r = await apiRequest("/leads", { ...f, side, consent }); if (r.ok) setDone(true); else setError(r.error ? tm(r.error) : t("Couldn't send it. Please try again.")); }
    catch { setError(t("Couldn't reach InRaf. Please try again or email us.")); } finally { setBusy(false); }
  };
  const L = "block text-sm font-medium";
  return (
    <Shell title={t("Join the Lisbon launch")}>
      <div className="mx-auto grid max-w-5xl gap-10 pt-4 md:grid-cols-[1fr_1.1fr] md:gap-16 md:pt-10">
        <div>
          <h1 className="font-display text-balance text-[2.6rem] font-extrabold leading-[1] tracking-[-0.02em] md:text-5xl">{t("Join the Lisbon launch")}</h1>
          <p className="mt-5 text-lg text-muted-foreground">{t("We're choosing the first shops and makers now. Tell us a little about yours.")}</p>
          <h2 className="font-display mt-8 text-xl font-bold">{t("What happens next")}</h2>
          <ol className="mt-3 list-decimal space-y-2 ps-5 text-muted-foreground">
            <li>{t("A person from InRaf reads it and writes to you.")}</li><li>{t("We talk for about 20 minutes, at your shop or by phone.")}</li><li>{t("If it suits you, we set up your listing or profile together.")}</li>
          </ol>
        </div>
        {done ? (
          <div className="rounded-[2rem] bg-secondary p-8 text-secondary-foreground" role="status" data-testid="join-done">
            <h2 className="font-display text-3xl font-bold">{t("Thank you. We have your details.")}</h2>
            <p className="mt-3">{t("We'll write to {email}. If you'd rather not wait, you can start now.", { email: f.email })}</p>
            <div className="mt-6">{side === "shop" ? <CtaLink href="/start?as=owner">{t("List Your Shop")}</CtaLink> : <CtaLink href="/for-makers#calculator">{t("Check the numbers")}</CtaLink>}</div>
          </div>
        ) : (
          <form onSubmit={(e) => void submit(e)} className="space-y-5" data-testid="form-join">
            {!LIVE && <Notice tone="mute">{t("This is the demo, so the form doesn't send anything. It works on inraf.com.")}</Notice>}
            <fieldset><legend className={L}>{t("Which one are you?")}</legend>
              <div className="mt-2 grid grid-cols-2 gap-3">{(["shop", "maker"] as const).map((x) => (
                <label key={x} className={`flex cursor-pointer items-center gap-2.5 rounded-2xl border-2 px-4 py-3 font-semibold ${side === x ? "border-primary bg-primary/5" : "border-border"}`}><input type="radio" name="side" checked={side === x} onChange={() => setSide(x)} className="accent-[hsl(var(--primary))]" data-testid={`join-${x}`} />{x === "shop" ? t("I have a shop") : t("I make things")}</label>))}</div>
            </fieldset>
            <label className={L}>{t("Your name")}<input required autoComplete="name" maxLength={120} value={f.name} onChange={set("name")} className={`${inputCls} mt-1`} data-testid="input-join-name" /></label>
            <label className={L}>{t("Email")}<input required type="email" autoComplete="email" maxLength={320} value={f.email} onChange={set("email")} className={`${inputCls} mt-1`} data-testid="input-join-email" /></label>
            <label className={L}>{side === "shop" ? t("Name of your shop") : t("What do you make?")}<input required maxLength={160} value={f.business} onChange={set("business")} className={`${inputCls} mt-1`} data-testid="input-join-business" /></label>
            <label className={L}>{side === "shop" ? t("Neighbourhood") : t("Where would you like to sell?")} <span className="font-normal text-muted-foreground">{t("(optional)")}</span><input maxLength={120} value={f.area} onChange={set("area")} className={`${inputCls} mt-1`} /></label>
            <label className={L}>{t("How did you hear about InRaf?")} <span className="font-normal text-muted-foreground">{t("(optional)")}</span><select value={f.heard} onChange={set("heard")} className={`${inputCls} mt-1`} data-testid="select-join-heard"><option value="">{t("Choose one")}</option>{Object.entries(LEAD_SOURCE_LABEL).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
            <div className="hidden" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} /></label></div>
            <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-4 w-4 accent-[hsl(var(--primary))]" data-testid="check-join-consent" /><span>{tj("InRaf may contact me about the launch. My details are kept for up to 12 months and deleted whenever I ask. See the {link}.", { link: <Link href="/privacy" className="underline">{t("Privacy Policy")}</Link> })}</span></label>
            <ErrorNote error={error} />
            <PrimaryButton type="submit" disabled={!LIVE || busy} data-testid="button-join">{busy ? t("Sending…") : t("Send")}</PrimaryButton>
          </form>
        )}
      </div>
    </Shell>
  );
}
