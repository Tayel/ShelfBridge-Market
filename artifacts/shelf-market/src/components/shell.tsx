import { COMPANY } from "@/lib/legal";
import { type ReactNode, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Bell, ChevronDown, Menu, UserRound } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LIVE, auth, useSession, useStore } from "@/lib/store";
import { actions } from "@/lib/actions";
import { ROLE_LABEL } from "@/lib/ops";
import type { Role } from "@/lib/types";
import { type FeatureKey, featureOn } from "@/lib/features";
import { msg, t } from "@/i18n";
import { LanguageSwitcher } from "@/components/language-switcher";

const HOME: Record<Role, string> = { owner: "/owner-dashboard", holder: "/dashboard", customer: "/scan", admin: "/admin" };

/** The compliance console that screens this marketplace's makers and monitors its sales. */
export const FINCRIME_OS_URL: string | null = import.meta.env.VITE_FINCRIME_OS_URL ?? (import.meta.env.DEV ? "http://localhost:5176/shelf-market" : null);

/** Items with `feature` show only while that module is on (or to the InRaf team, who check modules before launch). */
const MENU: { group: string; items: { href: string; label: string; feature?: FeatureKey }[] }[] = [
  { group: "InRaf", items: [{ href: "/for-shops", label: msg("For shops") }, { href: "/for-makers", label: msg("For makers") }, { href: "/pricing", label: msg("Pricing") }, { href: "/faq", label: msg("Questions") }] },
  { group: msg("Store owner"), items: [{ href: "/owner-dashboard", label: msg("Owner portal") }, { href: "/start?as=owner", label: msg("List a new shop") }, { href: "/makers", label: msg("Find makers"), feature: "makerProfiles" }, { href: "/messages", label: msg("Messages"), feature: "messaging" }] },
  { group: msg("Token holder"), items: [{ href: "/dashboard", label: msg("Holder portal") }, { href: "/explore", label: msg("Find a shelf") }, { href: "/saved", label: msg("Saved shelves") }] },
  { group: msg("Customer"), items: [{ href: "/offers/expiring", label: msg("About to expire") }, { href: "/offers/flying", label: msg("About to fly") }, { href: "/scan", label: LIVE ? msg("Scan a shelf") : msg("Scan a shelf (demo QR)") }, { href: "/orders", label: msg("My orders & receipts") }, { href: "/support", label: msg("Help & refunds") }] },
  { group: msg("Platform"), items: [{ href: "/admin", label: msg("Admin console") }, { href: "/notifications", label: msg("Notifications") }, { href: "/guide", label: LIVE ? msg("How InRaf works") : msg("Demo guide & limits") }, { href: "/about", label: msg("About & contact") }, ...(FINCRIME_OS_URL ? [{ href: FINCRIME_OS_URL, label: "In-Raf FinCrime OS ↗" }] : [])] },
];

export function Logo() {
  return (
    <Link href="/" className="inraf-wordmark" data-testid="link-home" aria-label={t("InRaf home")}>
      <span className="inraf-latin" aria-hidden="true">In</span>
      <span className="inraf-arabic" lang="ar" dir="rtl" aria-hidden="true">رف</span>
    </Link>
  );
}

export function DemoBadge() {
  const { live } = useSession();
  if (live) return null;
  return (
    <Link href="/guide" data-testid="badge-demo" title={t("Demo only. Nothing is real, no money moves.")}
      className="hidden rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground ring-1 ring-amber-300/60 whitespace-nowrap sm:inline-flex lg:hidden xl:inline-flex">
      {t("Demo · no real money")}
    </Link>
  );
}

/** Live mode: sign in, or the signed-in account with sign out. */
function Account() {
  const s = useSession();
  const [loc, go] = useLocation();
  if (!s.live) return null;
  if (!s.me) return (
    <button onClick={() => go(`/signin?next=${encodeURIComponent(loc)}`)} data-testid="button-signin"
      className="rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground">{t("Sign in")}</button>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-full p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground" aria-label={t("Account")} data-testid="button-account">
        <UserRound className="h-5 w-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-2xl">
        <DropdownMenuLabel className="font-normal"><span className="block font-semibold">{s.me.name || t("Your account")}</span><span className="block truncate text-xs text-muted-foreground">{s.me.email}</span></DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void auth.logout().then(() => go("/"))} data-testid="menu-signout">{t("Sign out")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RoleSwitch() {
  const st = useStore();
  const session = useSession();
  const [, go] = useLocation();
  const unread = st.notifications.filter((n) => n.role === st.role && !n.read).length;
  return (
    <div className="ms-auto flex items-center gap-1.5">
      <LanguageSwitcher />
      {/* Visitors on the live site have no portal yet, so there is nothing to switch between. */}
      {(!session.live || session.me) && <DropdownMenu>
        <DropdownMenuTrigger className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-primary/50 px-3 py-1.5 text-xs font-semibold text-primary" data-testid="button-role-switch">
          <span className="hidden text-muted-foreground sm:inline lg:hidden 2xl:inline">{t("View as")}</span> {t(ROLE_LABEL[st.role])} <ChevronDown className="h-3.5 w-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 rounded-2xl">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{session.live ? t("Choose which side of InRaf to look at. What you can change depends on your account.") : t("Demo view selector — simulation, not a login or permission check.")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={st.role} onValueChange={(v) => { const r = v as Role; actions.setRole(r); go(HOME[r]); }}>
            {(Object.keys(ROLE_LABEL) as Role[]).filter((r) => r !== "admin" || !session.live || session.me?.isAdmin).map((r) => (
              <DropdownMenuRadioItem key={r} value={r} data-testid={`option-role-${r}`}>{t(ROLE_LABEL[r])}</DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>}
      <Link href="/notifications" aria-label={t("Notifications, {count} unread", { count: unread })} data-testid="link-notifications"
        className="relative rounded-full p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground">
        <Bell className="h-5 w-5" />
        {unread > 0 && <span className="absolute -end-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground" data-testid="badge-unread">{unread}</span>}
      </Link>
      <Account />
      <DropdownMenu>
        <DropdownMenuTrigger className="rounded-full p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground" aria-label={t("Menu")} data-testid="button-menu">
          <Menu className="h-5 w-5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[80vh] w-60 overflow-y-auto rounded-2xl">
          {MENU.map((g, gi) => (
            <div key={g.group}>
              {gi > 0 && <DropdownMenuSeparator />}
              <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground">{t(g.group)}</DropdownMenuLabel>
              {g.items.filter((i) => (i.href !== "/admin" || !session.live || session.me?.isAdmin) && (!i.feature || featureOn(st, i.feature) || (session.live ? !!session.me?.isAdmin : st.role === "admin"))).map((i) => (
                <DropdownMenuItem key={i.href} onSelect={() => (i.href.startsWith("http") ? window.open(i.href, "_blank", "noopener") : go(i.href))} data-testid={`menu-${i.href.startsWith("http") ? "fincrime-os" : i.href.slice(1)}`}>{i.href.startsWith("http") ? i.label : t(i.label)}</DropdownMenuItem>
              ))}
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function Shell({ children, title, back, wide }: { children: ReactNode; title: string; back?: string; wide?: boolean }) {
  const [loc] = useLocation();
  const { live } = useSession();
  useEffect(() => { document.title = LIVE ? `${title} · InRaf` : `${title} · ${t("InRaf shelf-rental demo")}`; }, [title]);
  return (
    <div className="min-h-[100dvh] overflow-x-clip bg-background">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Logo />
          <DemoBadge />
          <nav aria-label={t("Main")} className="ms-4 hidden items-center gap-5 text-sm font-medium lg:flex">
            {([["/for-shops", t("For shops")], ["/for-makers", t("For makers")], ["/explore", t("Find a shelf")], ["/pricing", t("Pricing")]] as const).map(([h, l]) => <Link key={h} href={h} aria-current={loc === h ? "page" : undefined} className={`whitespace-nowrap transition hover:text-primary ${loc === h ? "text-primary" : ""}`}>{l}</Link>)}
          </nav>
          <RoleSwitch />
        </div>
      </header>
      <motion.main key={loc} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}
        className={`mx-auto ${wide ? "max-w-6xl" : "max-w-6xl"} px-4 pb-24 pt-6`}>
        {back && (
          <Link href={back} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="link-back">
            <ArrowLeft className="h-4 w-4" /> {t("Back")}
          </Link>
        )}
        {children}
      </motion.main>
      <footer className="border-t border-border/60 px-4 py-6 text-center text-xs text-muted-foreground">
        {live ? t("Amounts in euros. Rent is paid directly to stores and shoppers pay at the store's till; InRaf records payments but never holds rent or sales money. Tax rates shown are a guide, not tax advice.") : t("Browser-only demo. Amounts in demo euros; tax and fees are illustrative, not advice for any jurisdiction.")}{live ? " " : ` ${t("No real payments, signatures, identity checks, email or SMS.")} `}
        <Link href="/guide" className="underline" data-testid="link-footer-guide">{live ? t("How InRaf works") : t("Read the demo guide")}</Link>
        {" · "}<Link href="/pricing" className="underline">{t("Pricing")}</Link>{" · "}<Link href="/faq" className="underline">{t("Questions")}</Link>{" · "}<Link href="/lisbon/rent-shelf-space" className="underline">{t("Lisbon guides")}</Link>
        {" · "}<Link href="/about" className="underline" data-testid="link-footer-about">{t("About & contact")}</Link>
        {" · "}<Link href="/terms" className="underline" data-testid="link-footer-terms">{t("Terms")}</Link>
        {" · "}<Link href="/privacy" className="underline" data-testid="link-footer-privacy">{t("Privacy")}</Link>
        {live && <>{" · "}<Link href="/privacy/data-rights" className="underline" data-testid="link-footer-data-rights">{t("Your data rights")}</Link></>}
        {live && <p className="mx-auto mt-3 max-w-3xl" data-testid="footer-identity">
          {t("InRaf is operated by {operator}", { operator: COMPANY.operator })}{COMPANY.registeredIn ? t(", registered in {place}", { place: COMPANY.registeredIn }) : ""}{COMPANY.address ? `, ${COMPANY.address}` : ""}.
          {COMPANY.registration ? ` ${COMPANY.registration}.` : ""}{COMPANY.activities ? ` ${t("Activities: {list}.", { list: COMPANY.activities })}` : ""}
          {" "}{t("A shelf token is a record of your shelf contract: it is not money, not crypto and not an investment, and it gives no share of InRaf's profits.")}
        </p>}
      </footer>
    </div>
  );
}

export function PrimaryButton({ children, className = "", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...p}
      className={`inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-3.5 font-semibold text-primary-foreground shadow-[0_8px_24px_-10px_hsl(12_72%_52%/.6)] transition active:scale-[.97] hover:-translate-y-0.5 disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 ${className}`}>
      {children}
    </button>
  );
}

export function GhostButton({ children, className = "", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...p}
      className={`inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 disabled:opacity-40 ${className}`}>
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="inline-flex rounded-full bg-muted p-1">
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)} data-testid={`tab-${o.id}`}
          className={`relative rounded-full px-4 py-1.5 text-sm font-medium transition ${value === o.id ? "text-foreground" : "text-muted-foreground"}`}>
          {value === o.id && <motion.span layoutId="seg" className="absolute inset-0 rounded-full bg-background shadow-sm" />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Tile({ selected, onClick, children, disabled, testId }: { selected?: boolean; onClick?: () => void; children: ReactNode; disabled?: boolean; testId?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={selected} data-testid={testId}
      className={`group relative flex flex-col items-center justify-center gap-2 rounded-3xl border-2 p-5 text-center transition active:scale-[.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 ${selected ? "border-primary bg-primary/5" : "border-border hover:border-primary/40 hover:-translate-y-0.5"}`}>
      {children}
    </button>
  );
}

export function StepDots({ step, total }: { step: number; total: number }) {
  return (
    <div className="flex gap-1.5" aria-label={t("Step {step} of {total}", { step: step + 1, total })}>
      {Array.from({ length: total }).map((_, i) => (
        <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? "w-8 bg-primary" : i < step ? "w-3 bg-primary/40" : "w-3 bg-muted"}`} />
      ))}
    </div>
  );
}

export function PageTitle({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <h1 className="font-display text-4xl font-bold md:text-5xl">{title}</h1>
      {sub && <p className="max-w-xl text-muted-foreground">{sub}</p>}
      {children}
    </div>
  );
}
