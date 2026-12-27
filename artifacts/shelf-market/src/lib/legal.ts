/**
 * Who runs InRaf and which version of the legal terms is in force. Used by the Terms, Privacy and About pages and by
 * the server, which records the version each person agreed to when they sign in.
 */
export const COMPANY = {
  brand: "InRaf",
  /** The company that operates inraf.com. Replace with the exact registered name, country and address. */
  operator: "Qistas Chain",
  registeredIn: "",
  address: "",
  /** The registration line exactly as it should appear in the footer, e.g. the registry, licence or commercial
   *  registration number. Left blank until confirmed: nothing is shown rather than a made-up number. */
  registration: "",
  /** Licensed or registered activities, as stated in the licence. Blank until confirmed. */
  activities: "",
  email: "tayel@qistaschain.com",
  whatsapp: "",
};

/** Bump when the Terms or Privacy Policy change in substance: people agree again at their next sign-in. */
// 2026-12-01.1: brand profiles, messages, map pins and OpenStreetMap, monthly sales reports, history of changes,
// marketplace statistics. Drafted for counsel's review (docs/legal-review-2026-12.md) before it goes live.
// 2026-12-27.1: shop plans and the placement fee replace the old service fee; launch sign-ups. Needs counsel's review.
export const TERMS_VERSION = "2026-12-27.1";
// 3 December 2026: Privacy Policy adds visit statistics (Vercel Web Analytics, no cookies) and error reports. No new
// agreement needed: no new kind of personal data beyond technical data, and no new provider.
export const TERMS_UPDATED = "27 December 2026";
