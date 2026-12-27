import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { Shell, PageTitle } from "@/components/shell";
import { CtaLink } from "@/components/marketing";
import { LIVE, apiRequest, refresh, useStore } from "@/lib/store";
import { t } from "@/i18n";

/** Where Stripe sends people after paying one of InRaf's invoices. The server asks Stripe whether it was really paid. */
export default function BillingDone() {
  const session = new URLSearchParams(useSearch()).get("session");
  const role = useStore().role;
  const [s, setS] = useState<"checking" | "paid" | "unpaid">(LIVE && session ? "checking" : "unpaid");
  useEffect(() => {
    if (!LIVE || !session) return;
    let on = true;
    void apiRequest<{ paid?: boolean }>("/billing/confirm", { session }).then(async (r) => { if (r.paid) await refresh(); if (on) setS(r.paid ? "paid" : "unpaid"); }).catch(() => { if (on) setS("unpaid"); });
    return () => { on = false; };
  }, [session]);
  return (
    <Shell title={t("Card payment")}>
      <div className="mt-16" role="status" data-testid={`billing-${s}`}>
        <PageTitle title={s === "checking" ? t("Checking your payment…") : s === "paid" ? t("Payment received") : t("No payment recorded yet")}
          sub={s === "paid" ? t("Your receipt is in your account.") : s === "unpaid" ? t("If you just paid, it can take a few minutes. Check the invoice before you pay again.") : undefined}>
          {s !== "checking" && <CtaLink href={role === "owner" ? "/owner-dashboard?tab=money" : "/dashboard?tab=money"}>{t("Back to my invoices")}</CtaLink>}
        </PageTitle>
      </div>
    </Shell>
  );
}
