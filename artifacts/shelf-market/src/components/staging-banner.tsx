/**
 * A slim bar on staging and preview deployments so nobody mistakes them for inraf.com. Production builds never
 * render it, so the live design is unchanged. Vercel sets VITE_VERCEL_ENV for Vite builds; VITE_APP_ENV=staging
 * forces it on for any other staging host.
 */
import { t } from "@/i18n";

const env = import.meta.env.VITE_APP_ENV || import.meta.env.VITE_VERCEL_ENV || "";
export const IS_STAGING = env === "staging" || env === "preview";

export function StagingBanner() {
  if (!IS_STAGING) return null;
  return (
    <div role="status" className="sticky top-0 z-[60] bg-amber-400 px-4 py-1 text-center text-xs font-semibold text-amber-950" data-testid="banner-staging">
      {t("Staging copy for testing: not inraf.com. Data here is test data and can be wiped.")}
    </div>
  );
}
