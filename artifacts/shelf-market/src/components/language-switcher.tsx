import { Globe } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LOCALES, LOCALE_LABELS, LOCALE_NAMES, LOCALE_TAG, type Locale, setLocale, t, useLocale } from "@/i18n";

/** Header language menu. Changing language keeps the page you're on. */
export function LanguageSwitcher() {
  const locale = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={t("Language")} data-testid="button-language"
        className="inline-flex items-center gap-1 rounded-full p-2 text-xs font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground">
        <Globe className="h-5 w-5" />
        <span className="hidden sm:inline" lang={LOCALE_TAG[locale]}>{LOCALE_NAMES[locale]}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 rounded-2xl">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("Language")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={locale} onValueChange={(v) => void setLocale(v as Locale)}>
          {LOCALES.map((l) => (
            <DropdownMenuRadioItem key={l} value={l} lang={LOCALE_TAG[l]} dir={l === "ar" ? "rtl" : "ltr"} data-testid={`option-lang-${l}`}>
              {LOCALE_LABELS[l]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
