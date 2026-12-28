/** The demo: five example shops to walk around in. The only place they exist. Nothing done here is saved or sent. */
import { useEffect, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { ArrowRight } from "lucide-react";
import { Shell, PrimaryButton, GhostButton, Segmented } from "@/components/shell";
import { Modal } from "@/components/kit";
import { CountryPills, DEMO_NAMES, DemoBadge } from "@/components/walkin-bits";
import { useSetParams } from "@/hooks/use-url-param";
import { STYLES } from "@/lib/walkin-shop";
import type { ShopStyle } from "@/lib/types";
import { demoInfo } from "@/lib/demo-facts";
import { getLocale, t } from "@/i18n";

export default function Demo() {
  const q = new URLSearchParams(useSearch());
  const setParams = useSetParams();
  const [, go] = useLocation();
  const shop: ShopStyle = STYLES.find((x) => x.id === q.get("shop"))?.id ?? "pt";
  const role = q.get("as") === "owner" ? "owner" : "maker";
  const frame = useRef<HTMLIFrameElement>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.source === frame.current?.contentWindow && e.data?.type === "inraf:request") setDone(true);
      if (e.origin === window.location.origin && e.source === frame.current?.contentWindow && (e.data?.type === "inraf:entered" || e.data?.type === "inraf:relabel") && STYLES.some((x) => x.id === e.data.shop))
        frame.current?.contentWindow?.postMessage({ type: "inraf:info", info: demoInfo(e.data.shop as ShopStyle, e.data.makers ?? {}) }, window.location.origin);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);

  const src = `/walkin/index.html?embed=1&role=${role === "owner" ? "owner" : "renter"}&shop=${shop}&lang=${getLocale()}`;
  return (
    <Shell title={t("Try a demo shop")} back="/" wide>
      <div className="flex flex-col items-center text-center">
        <DemoBadge />
        <h1 className="font-display mt-3 text-4xl font-bold md:text-5xl">{t("Try a demo shop")}</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">{t("See how renting works before you join. These are example shops, so nothing in them is for rent.")}</p>
        <div className="mt-6"><Segmented value={role} options={[{ id: "maker", label: t("As a maker") }, { id: "owner", label: t("As a shop owner") }]} onChange={(v) => setParams({ as: v === "owner" ? "owner" : null })} /></div>
        <div className="mt-4 [&>div]:justify-center"><CountryPills value={shop} onChange={(s) => setParams({ shop: s })} label={t("Country")} /></div>
      </div>
      <iframe ref={frame} key={src} src={src} title={`${t("Demo")}: ${DEMO_NAMES[shop]}`} data-testid="demo-frame"
        className="mt-5 block w-full rounded-[1.75rem] border-0 bg-[#16302a]" style={{ height: "min(78vh, 760px)", minHeight: 560 }} />
      <p className="mt-3 text-center text-sm text-muted-foreground">{t("Demo shop, nothing here is for rent")}</p>
      <Modal open={done} onClose={() => setDone(false)} title={t("This was a demo")}>
        <p className="text-sm text-muted-foreground" data-testid="demo-done">{t("Nothing was sent. In a real shop, this space would now be filled in on your application.")}</p>
        <div className="mt-6 flex flex-col gap-2">
          <PrimaryButton onClick={() => go("/start?as=holder")} data-testid="button-demo-start">{t("Find Your Shelf")} <ArrowRight className="h-4 w-4" /></PrimaryButton>
          <GhostButton onClick={() => setDone(false)} data-testid="button-demo-back">{t("Back to the demo")}</GhostButton>
        </div>
      </Modal>
    </Shell>
  );
}
