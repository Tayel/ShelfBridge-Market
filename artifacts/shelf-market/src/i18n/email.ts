/**
 * The sign-in email in each language. Kept small and self-contained so the server can import it (with a relative
 * path) without pulling in the site's locale dictionaries. {minutes} is the link's lifetime.
 */
import type { Locale } from "./core";

interface SignInEmail { subject: string; textIntro: string; htmlIntro: string; button: string; textNote: string; htmlNote: string }

const SIGN_IN: Record<Locale, SignInEmail> = {
  en: {
    subject: "Your InRaf sign-in link",
    textIntro: "Sign in to InRaf:",
    htmlIntro: "Tap the button to sign in to InRaf.",
    button: "Sign in to InRaf",
    textNote: "This link works once and expires in {minutes} minutes. If you didn't ask for it, ignore this email.",
    htmlNote: "This link works once and expires in {minutes} minutes. If you didn't ask for it, you can ignore this email.",
  },
  ar: {
    subject: "لينك الدخول بتاعك على InRaf",
    textIntro: "ادخل على InRaf:",
    htmlIntro: "دوس على الزرار عشان تدخل على InRaf.",
    button: "ادخل على InRaf",
    textNote: "اللينك ده بيشتغل مرة واحدة بس، وبيخلص بعد {minutes} دقيقة. لو انت ما طلبتوش، تجاهل الإيميل ده.",
    htmlNote: "اللينك ده بيشتغل مرة واحدة بس، وبيخلص بعد {minutes} دقيقة. لو انت ما طلبتوش، ممكن تتجاهل الإيميل ده.",
  },
  tr: {
    subject: "InRaf giriş bağlantın",
    textIntro: "InRaf'a giriş yap:",
    htmlIntro: "InRaf'a giriş yapmak için butona dokun.",
    button: "InRaf'a giriş yap",
    textNote: "Bu bağlantı yalnızca bir kez çalışır ve {minutes} dakika sonra geçersiz olur. Bunu sen istemediysen bu e-postayı görmezden gel.",
    htmlNote: "Bu bağlantı yalnızca bir kez çalışır ve {minutes} dakika sonra geçersiz olur. Bunu sen istemediysen bu e-postayı görmezden gelebilirsin.",
  },
  pt: {
    subject: "O teu link para iniciar sessão no InRaf",
    textIntro: "Inicia sessão no InRaf:",
    htmlIntro: "Toca no botão para iniciares sessão no InRaf.",
    button: "Iniciar sessão no InRaf",
    textNote: "Este link só funciona uma vez e expira dentro de {minutes} minutos. Se não foste tu a pedi-lo, ignora este email.",
    htmlNote: "Este link só funciona uma vez e expira dentro de {minutes} minutos. Se não foste tu a pedi-lo, podes ignorar este email.",
  },
};

const HTML_LANG: Record<Locale, string> = { en: "en", ar: "ar-EG", tr: "tr", pt: "pt-PT" };

/** Subject, plain-text body and HTML body of the sign-in email. The link is inserted as is. */
export function signInEmail(lang: Locale, link: string, minutes: number) {
  const s = SIGN_IN[lang] ?? SIGN_IN.en;
  const fill = (x: string) => x.replace("{minutes}", String(minutes));
  const attrs = lang === "en" ? "" : ` lang="${HTML_LANG[lang]}"${lang === "ar" ? ' dir="rtl"' : ""}`;
  const text = `${s.textIntro}\n\n${link}\n\n${fill(s.textNote)}`;
  const html = `<div${attrs} style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1f1a17">
    <p>${s.htmlIntro}</p>
    <p><a href="${link}" style="display:inline-block;background:#d0532f;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600">${s.button}</a></p>
    <p style="color:#6b625c;font-size:14px">${fill(s.htmlNote)}</p></div>`;
  return { subject: s.subject, text, html };
}
