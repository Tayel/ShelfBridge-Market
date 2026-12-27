import { Link } from "wouter";
import { Shell } from "@/components/shell";
import { CtaLink, FaqList, FinalCall, Section, usePageMeta } from "@/components/marketing";
import { t, tj } from "@/i18n";

export default function FaqPage() {
  usePageMeta("/faq");
  return (
    <Shell title={t("Questions from shops and makers")} wide>
      <h1 className="font-display max-w-3xl pt-4 text-[2.6rem] font-extrabold leading-[1] tracking-[-0.02em] md:pt-10 md:text-6xl">{t("Questions")}</h1>
      <p className="mt-5 max-w-xl text-lg text-muted-foreground">{tj("Something missing? {link}.", { link: <Link href="/support" className="font-semibold text-primary underline">{t("Ask us")}</Link> })}</p>
      <Section id="for-shops" title={t("For shops")}><FaqList ids={["shop-cost", "no-maker", "who-decides"]} /></Section>
      <Section id="for-makers" title={t("For makers")}><FaqList ids={["maker-cost", "sell", "unsold"]} /></Section>
      <Section id="for-both" title={t("For both")}><FaqList side="both" /></Section>
      <FinalCall title={t("Ready to take a look?")} text={t("Listing and applying are free.")}><CtaLink href="/for-shops">{t("I'm a Shop Owner")}</CtaLink><CtaLink href="/for-makers" tone="light">{t("I'm a Maker")}</CtaLink></FinalCall>
    </Shell>
  );
}
