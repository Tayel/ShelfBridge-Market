/** The 16 spaces of every shop, named with inraf.com's own words. cm is width, depth, height in the Portuguese design; other countries differ by a few cm. */
export const SPACES = {
  s0: { kind: "shelf", name: {"en": "Shelf 1", "ar": "رف 1", "tr": "Raf 1", "pt": "Prateleira 1"}, cm: [96, 50, 90] },
  s1: { kind: "shelf", name: {"en": "Shelf 2", "ar": "رف 2", "tr": "Raf 2", "pt": "Prateleira 2"}, cm: [96, 50, 90] },
  s2: { kind: "shelf", name: {"en": "Shelf 3", "ar": "رف 3", "tr": "Raf 3", "pt": "Prateleira 3"}, cm: [96, 50, 90] },
  s3: { kind: "shelf", name: {"en": "Shelf 4", "ar": "رف 4", "tr": "Raf 4", "pt": "Prateleira 4"}, cm: [96, 50, 90] },
  s4: { kind: "shelf", name: {"en": "Shelf 5", "ar": "رف 5", "tr": "Raf 5", "pt": "Prateleira 5"}, cm: [96, 50, 90] },
  s5: { kind: "shelf", name: {"en": "Shelf 6", "ar": "رف 6", "tr": "Raf 6", "pt": "Prateleira 6"}, cm: [96, 50, 90] },
  s6: { kind: "shelf", name: {"en": "Shelf 7", "ar": "رف 7", "tr": "Raf 7", "pt": "Prateleira 7"}, cm: [96, 50, 90] },
  s7: { kind: "shelf", name: {"en": "Shelf 8", "ar": "رف 8", "tr": "Raf 8", "pt": "Prateleira 8"}, cm: [96, 50, 90] },
  wL: { kind: "window", name: {"en": "Left window", "ar": "الفاترينة الشمال", "tr": "Sol vitrin", "pt": "Montra esquerda"}, cm: [170, 54, 150] },
  wR: { kind: "window", name: {"en": "Right window", "ar": "الفاترينة اليمين", "tr": "Sağ vitrin", "pt": "Montra direita"}, cm: [170, 54, 150] },
  tab: { kind: "table", name: {"en": "Central display table", "ar": "ترابيزة عرض في النص", "tr": "Orta teşhir masası", "pt": "Mesa de exposição central"}, cm: [145, 75, 80] },
  vit: { kind: "vitrine", name: {"en": "Glass vitrine", "ar": "فاترينة إزاز", "tr": "Cam vitrin", "pt": "Vitrine de vidro"}, cm: [108, 55, 46] },
  till: { kind: "till", name: {"en": "By the till", "ar": "جنب الكاشير", "tr": "Kasa yanı", "pt": "Junto à caixa"}, cm: [72, 60, 62] },
  cor: { kind: "corner", name: {"en": "Brand corner", "ar": "ركن ماركة", "tr": "Marka köşesi", "pt": "Canto de marca"}, cm: [200, 115, 175] },
  wall: { kind: "wall", name: {"en": "Wall display", "ar": "عرض على الحيطة", "tr": "Duvar teşhiri", "pt": "Exposição de parede"}, cm: [152, 5, 114] },
  pav: { kind: "pavement", name: {"en": "Pavement stand", "ar": "ستاند على الرصيف", "tr": "Kaldırım standı", "pt": "Expositor no passeio"}, cm: [84, 50, 80] },
} as const;

export type SpaceId = keyof typeof SPACES;

/**
 * "Explore your space": which 3D spaces stand for each drawn spot, by kind of business.
 * A spot that is not listed here has no match in the 3D shop and stays in the drawing only.
 */
export const AREA_TO_SPACES: Record<string, Record<string, SpaceId[]>> = {
  street: { window: ["wL", "wR"], wall: ["s4", "s5", "s6", "s7"], vitrine: ["vit"], corner: ["cor"], table: ["tab"] },
  mall: { storefront: ["wL", "wR"], promo: ["s2", "s3", "s4", "s5", "s6", "s7"], island: ["tab"], checkout: ["till"] },
  airport: { dutyfree: ["s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7"], perfume: ["vit"], till: ["till"] },
  hotel: { reception: ["till"], giftshop: ["vit"], lobbyshelf: ["s4", "s5", "s6", "s7"], console: ["tab"] },
  factory: { outlet: ["tab"], wholesale: ["till"] },
  supermarket: { aisle: ["s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7"], brand: ["cor"], checkout: ["till"] },
  cafe: { retail: ["s4", "s5", "s6", "s7"], counter: ["till"], pastry: ["vit"], corner: ["cor"], window: ["wL"] },
  other: { shelf: ["s4", "s5", "s6", "s7"], counter: ["till"], table: ["tab"], window: ["wL"] },
};

/** Four more spots that only street shops get, listed as 6 to 9: spaces, units, suggested price in euros. */
export const STREET_EXTRA_AREAS: { id: string; spaces: SpaceId[]; units: number; price: number }[] = [
  { id: "xtop", spaces: ["s0", "s1", "s2", "s3"], units: 4, price: 45 },
  { id: "xtill", spaces: ["till"], units: 1, price: 30 },
  { id: "xwall", spaces: ["wall"], units: 1, price: 35 },
  { id: "xpav", spaces: ["pav"], units: 1, price: 50 },
];
