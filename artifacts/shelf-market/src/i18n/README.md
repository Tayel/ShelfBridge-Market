# Languages on InRaf

English (default), Egyptian Arabic (`ar`, right-to-left), Turkish (`tr`) and European Portuguese (`pt`).
People pick a language in the header (globe). The choice is stored in `localStorage` (`inraf.lang`) and can be
set by link with `?lang=ar|tr|pt|en`. `<html lang dir>` follow the choice; Arabic flips the layout.

## How strings are written

The English text is the key. Each other language has a dictionary from that English to its own words, split by
area of the site in `locales/<lang>/<area>.ts`. Anything missing falls back to English (and `pnpm test` fails).

```tsx
import { t, tj, tm, msg } from "@/i18n";          // in src/lib use: import { t } from "../i18n/core";

<h1>{t("Find a shelf")}</h1>
<input placeholder={t("Shop name")} aria-label={t("Shop name")} />
t("Rent {amount} a month", { amount: usd(rent) })             // placeholders in braces, same names in every language
t("{count} shelf", { count: n }, "{count} shelves")           // plural: dictionary value may be { one, two, few, many, other, zero }
tj("Read the {terms} first.", { terms: <Link href="/terms">{t("Terms")}</Link> })   // links/bold inside one sentence
tm(result.error)                                              // finished English sentences from the rules/server/notifications
const STEPS = [{ title: msg("A shop lists a shelf") }];       // constants: mark with msg(), translate at render: t(s.title)
```

Rules:
- Never call `t()` at module top level (it runs once, in whatever language was active then). Mark with `msg()` and
  call `t()` when rendering. Changing language re-renders the whole app (`App.tsx` keys it by locale).
- One sentence = one key. Don't glue translated fragments into a sentence; word order differs per language.
- Translate what people read: text, `aria-label`, `title`, `placeholder`, `alt`, toasts, `document.title`, empty
  and error states. Don't translate data (shop names, cities, product names, what people typed), brand names,
  `data-testid`s, routes, stored enum values, CSV/JSON exports, or PDF documents.
- Signed agreement text (`lib/agreement.ts`) stays English: it is fingerprinted and is the governing record. The
  page around it is translated and says so.
- Legal pages are translated for convenience and marked for lawyer review; the English text governs.
- Use logical Tailwind classes (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`, `border-s`,
  `rounded-e`) so Arabic mirrors itself. Arrows and chevrons flip by CSS (`index.css`); add `rtl-flip` to any other
  icon that points along the reading direction.
- Check: `node scripts/i18n-check.mjs [files…]` lists strings each language is missing.

## Voice

Write the way people talk, not formal or machine-like. Short sentences. Keep placeholders, numbers, `€`, `%`,
emoji and the brand **InRaf** exactly as they are (in Arabic text too, Latin letters). Digits stay 0–9.

- **ar — Egyptian Arabic (Masri), not Modern Standard Arabic.** e.g. "مينفعش" not "لا يمكن", "جرّب تاني" not
  "حاول مرة أخرى", "عايز", "دلوقتي", "إزاي", "بتاعك", "اللي", "كده". Address people with the common masculine
  imperative ("اختار", "ادخل") or neutral phrasing. Legal pages: plain, clear Egyptian Arabic, a little more careful.
  Never reference religious law.
- **tr — everyday Turkish**, informal "sen" ("Giriş yap", "Rafını paylaş"). Natural app Turkish, not stiff.
- **pt — European Portuguese (Portugal), not Brazilian.** Informal "tu" ("Inicia sessão", "Escolhe uma
  prateleira"). PT-PT words: renda (rent), telemóvel, ecrã, registar, equipa, utilizador, ficheiro, receção,
  montra, caução, encomenda. No gerund-heavy Brazilian forms ("a carregar…", not "carregando…").

## Glossary (use these every time)

| English | ar (Masri) | tr | pt (PT-PT) |
|---|---|---|---|
| shelf / shelves | رف / رفوف | raf / raflar | prateleira / prateleiras |
| shelf token | توكن الرف | raf tokeni | token de prateleira |
| token holder / holder | صاحب التوكن | token sahibi | titular do token |
| maker / makers | صانع / صنّاع | üretici / üreticiler | criador / criadores |
| store owner / shop owner / owner | صاحب المحل | dükkân sahibi | dono da loja |
| shop / store | محل | dükkân | loja |
| customer / shopper | زبون | müşteri | cliente |
| rent | إيجار | kira | renda |
| deposit | تأمين | depozito | caução |
| service fee | رسوم الخدمة | hizmet bedeli | taxa de serviço |
| placement fee | رسوم حجز الرف | yerleştirme bedeli | taxa de colocação |
| plan (shop plan) | باقة | plan | plano |
| share of sales / commission | نسبة من المبيعات | satış payı | percentagem das vendas |
| offer | عرض | teklif | proposta |
| agreement / contract | عقد | sözleşme | contrato |
| renew / renewal | تجديد | yenileme | renovar / renovação |
| sign in / sign out | تسجيل الدخول / تسجيل الخروج (button: ادخل / اخرج) | giriş yap / çıkış yap | iniciar sessão / terminar sessão |
| till | الكاشير | kasa | caixa |
| receipt | إيصال | fiş | recibo |
| order | طلب | sipariş | compra |
| refund | استرجاع الفلوس | iade | reembolso |
| settlement | تسوية | hesap kapama | acerto |
| stock / delivery | البضاعة / تسليم البضاعة | stok / teslimat | stock / entrega |
| product | منتج | ürün | produto |
| portal / dashboard | لوحة | panel | painel |
| admin console | لوحة الإدارة | yönetim paneli | consola de administração |
| notifications | الإشعارات | bildirimler | notificações |
| scan a shelf (QR) | امسح كود الرف | rafın QR kodunu tara | lê o código QR da prateleira |
| demo | تجريبي (ديمو) | demo | demonstração |
| approved / pending / rejected | متوافق عليه / مستني المراجعة / مرفوض | onaylandı / beklemede / reddedildi | aprovada / pendente / recusada |
| dispute | خلاف | anlaşmazlık | disputa |
| month / months | شهر / شهور | ay | mês / meses |
| Egypt · Portugal · Hungary · Türkiye · UAE | مصر · البرتغال · المجر · تركيا · الإمارات | Mısır · Portekiz · Macaristan · Türkiye · BAE | Egito · Portugal · Hungria · Turquia · EAU |
