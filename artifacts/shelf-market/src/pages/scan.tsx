import { useState } from "react";
import { Link } from "wouter";
import { QrCode } from "lucide-react";
import { Shell, PageTitle } from "@/components/shell";
import { Card, Empty, Pill } from "@/components/kit";
import { ShelfQr } from "@/components/qr";
import { SameBrowserBanner } from "@/pages/catalog";
import { LIVE, useStore } from "@/lib/store";
import { shelfBlockReason, shelfLabel } from "@/lib/selectors";
import { countryName } from "@/lib/data";
import { t } from "@/i18n";

/** Customer entry: stand-in for physically scanning a shelf QR. */
export default function Scan() {
  const st = useStore();
  const [qr, setQr] = useState<string | null>(null);
  const shelves = st.tokens.filter((tk) => !tk.released && (
    !shelfBlockReason(st, tk) ||
    st.listings.some((l) => l.tokenId === tk.id && l.status === "active")
  ));
  return (
    <Shell title={t("Scan a shelf")}>
      <PageTitle title={t("Scan a shelf")} sub={LIVE ? t("Scan the QR code on the shelf with your phone camera, or pick a shelf below.") : t("In a real store you'd scan the code on the shelf. Here, pick one of the demo shelves — or open its QR and scan it with this device.")} />
      <div className="mx-auto mt-6 max-w-2xl"><SameBrowserBanner /></div>
      <div className="mx-auto mt-6 grid max-w-3xl gap-4 sm:grid-cols-2">
        {shelves.length === 0 && <div className="sm:col-span-2"><Empty title={t("No shelves selling yet")} text={t("Shelves appear here once a contract is active and a product is on sale.")} /></div>}
        {shelves.map((tk) => {
          const shop = st.shops.find((s) => s.id === tk.shopId);
          if (!shop) return null;
          const block = shelfBlockReason(st, tk);
          const n = st.listings.filter((l) => l.tokenId === tk.id && l.status === "active").length;
          return (
            <Card key={tk.id} testId={`card-scan-${tk.id}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-display text-lg font-bold">{shop.name}</p>
                  <p className="text-xs text-muted-foreground">{shelfLabel(shop, tk.slot)} · {shop.city}, {t(countryName(shop.country))} · {t("{count} product", { count: n }, "{count} products")}</p>
                </div>
                <Pill tone={block ? "bad" : n ? "good" : "mute"}>{block ? t("blocked") : n ? t("live") : t("awaiting products")}</Pill>
              </div>
              <div className="mt-4 flex gap-2">
                <Link href={`/catalog/${tk.id}`} className="flex-1 rounded-full bg-primary py-2.5 text-center text-sm font-semibold text-primary-foreground" data-testid={`link-catalog-${tk.id}`}>{t("Open catalog")}</Link>
                <button onClick={() => setQr(qr === tk.id ? null : tk.id)} className="inline-flex items-center gap-1 rounded-full border border-border px-3 text-sm" data-testid={`button-qr-${tk.id}`}><QrCode className="h-4 w-4" />QR</button>
              </div>
              {qr === tk.id && <div className="mt-4"><ShelfQr tokenId={tk.id} label={shelfLabel(shop, tk.slot)} size={180} /></div>}
            </Card>
          );
        })}
      </div>
      <p className="mt-8 text-center text-sm"><Link href="/orders" className="text-primary underline" data-testid="link-orders">{t("My orders & receipts")}</Link></p>
    </Shell>
  );
}
