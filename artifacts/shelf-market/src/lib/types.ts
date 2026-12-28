export type Role = "owner" | "holder" | "customer" | "admin";
export type ShopStatus = "pending" | "approved" | "suspended";

export interface ShelfSpec { widthCm: number; heightCm: number; depthCm: number; capacity: number; }

export interface RentalTerms {
  months: number;
  deposit: number;
  taxRate: number; // illustrative %
  renewal: "manual" | "auto-offer" | "none";
  lateFeePct: number;
  graceDays: number;
  maintenance: string;
  liability: string;
  display: string;
  dispute: string;
  /** Days of written notice either side gives to end the contract early. Older contracts may lack it. */
  noticeDays?: number;
  /** Which country's law governs the contract, and which courts hear disputes. */
  governingLaw?: string;
}

export interface Shop {
  id: string; name: string; country: string; city: string; location: string;
  business: string; width: number; depth: number; bricks: number[];
  tiers: number; price: number; categories: string[]; restrictions: string[];
  seeded: boolean; hue: number;
  // BRD additions
  address: string; registration: string; ownerName: string;
  status: ShopStatus; statusNote?: string;
  shelf: ShelfSpec; terms: RentalTerms; floorNote: string;
  createdAt: string; legacy?: boolean;
  // Marketplace listing attributes (search, filters, trust)
  listing: ShopListing;
  /** "airport": a shop inside an airport, where About to Fly Inside shelves live. Absent: a neighbourhood shop. */
  venue?: "airport";
  /** The kind of place, from the "I have a shop" journey (street, mall, airport, hotel...). Absent on older stores. */
  place?: VenueType;
  /** The shop's space, spot by spot. Missing on shops that keep one rent for every shelf (src/lib/units.ts). */
  spaces?: ShopSpot[];
  /** Which country's 3D shop stands for this one in the walk-in. */
  style?: ShopStyle;
  /** Closed by its owner: hidden from everyone else, never deleted. */
  closedAt?: string;
  /** Opening hours as the owner writes them, e.g. "Sat–Thu 9:00–22:00, Fri 14:00–22:00". */
  hours?: string;
  photos: ShopPhoto[];
  /** Live mode: the account that owns this store. Absent on samples and in the browser-only demo. */
  ownerUserId?: string;
  /** The InRaf plan the owner chose. Absent = Starter at today's price. */
  plan?: ShopPlan;
  /** What the owner tells makers about the shop (src/lib/trust.ts). Declared, not checked. */
  trust?: ShopTrust;
  /** What InRaf checked, and when. A check goes when the thing it covers changes. */
  checks?: Partial<Record<ShopCheckKey, Check>>;
  /** Added by the API from real rentals. Never stored. */
  record?: TrustRecord;
}

export interface Check { at: string; /** who at InRaf; only the InRaf team sees it */ by?: string }
export type ShopCheckKey = "registration" | "license" | "visited" | "spaces" | "traffic";
export interface SpotFacts { photo?: string; takenOn?: string; light?: boolean; socket?: boolean; locks?: boolean }
export interface ShopTrust {
  license?: { number: string; issuer?: string; until?: string };
  /** Added by the API when the licence is on file but not shown to this person. Never stored. */
  licenseOnFile?: boolean;
  /** Show the registration and licence numbers to everyone. Off: only to makers who asked for a shelf there. */
  showRegistration?: boolean;
  /** A maker's first rental here can be one month. */
  trial?: boolean;
  busy?: string; customers?: string; /** what the shop itself sells */ sells?: string;
  payment?: "shop" | "maker" | "both"; restock?: "shop" | "maker" | "both"; reports?: "weekly" | "monthly";
  /** by spot id */
  spots?: Record<string, SpotFacts>;
}
export interface TrustRecord { rentals: number; finished: number; reviews: number; stars?: number; due?: number; onTime?: number }
export interface Certificate { kind: "food" | "beauty" | "safety" | "organic" | "other"; number: string; issuer?: string; until?: string; checked?: Check }
export type HandoverPhase = "start" | "end";
export interface Handover {
  by: "owner" | "holder"; at: string; condition: "good" | "marks" | "damaged"; units: number; note?: string;
  confirmed?: { at: string; by: "owner" | "holder" }; disputed?: { at: string; by: "owner" | "holder"; note: string };
}
export interface RentalReview { stars: number; text?: string; at: string }

export type PhotoKind = "front" | "inside" | "shelf";
export interface ShopPhoto {
  url: string; // https URL, or a compressed data URL for photos uploaded in this browser
  kind: PhotoKind;
  caption?: string;
  source: "owner" | "stock"; // stock = real photo of a similar shop, used for sample stores
  addedAt: string;
}

export type ShelfType = "eye-level" | "endcap" | "checkout" | "fridge" | "window";
export type PricingModel = "fixed" | "share" | "hybrid";
export type CancellationPolicy = "flexible" | "moderate" | "strict";
export type AccessTier = "open" | "premium";

export interface ShopListing {
  shelfType: ShelfType;
  footTraffic: number; // shoppers per day, owner-declared
  features: string[]; // ids from FEATURES
  instantBook: boolean; // owner pre-agrees to the standard terms
  pricing: PricingModel;
  salesSharePct: number; // used when pricing is "share" or "hybrid"
  cancellation: CancellationPolicy;
  access: AccessTier;
  responseRate: number; // %
  responseHours: number;
  ownerSince: number; // year
  sellsWell: string;
  nearby: string[];
  geo?: [number, number]; // lat, lng
}

export type TokenStage = "A" | "requested" | "approved" | "rejected" | "B";

export interface Token {
  id: string; shopId: string; slot: number; stage: TokenStage; rent: number; createdAt: string;
  holderId: string; contractId: string;
  suspended?: boolean; released?: boolean;
  /** Added by the API for visitors: the shelf is held by a request that isn't signed yet. Never stored. */
  pending?: boolean;
  // legacy fields from v1 (kept for transparency)
  productId?: string; origin?: string; qty?: number; stockCost?: number;
  sold: number; revenue: number; sales: { at: string; amount: number }[];
}

export interface Holder {
  id: string; name: string; kind: "individual" | "company"; country: string;
  registration: string; // demo value only
  verification: "not-started" | "demo-reviewed";
  seeded: boolean;
  /** Public brand page (Stage 2, switch `makerProfiles`). Shown to others only while published. */
  profile?: MakerProfile;
  /** Added by the API for the shops this maker deals with. Never stored. */
  record?: TrustRecord;
}

export interface MakerProfile {
  brand: string; tagline: string; story: string;
  /** What they make: ids from MAKER_KINDS (src/lib/marketplace.ts). */
  kinds: string[];
  /** Who buys from them, in their words. */
  customers: string;
  city: string; country: string; website?: string; instagram?: string; logo?: string;
  published: boolean; publishedAt?: string; updatedAt: string;
}

/** One product's line in a monthly sales report: what the shop reports, and what InRaf had recorded. */
export interface SalesReportLine { listingId: string; name: string; sku: string; units: number; revenue: number; recordedUnits: number; recordedRevenue: number }
/** A shop's sales for one shelf and month, which the maker confirms or disputes (Stage 2, switch `salesReporting`). */
export interface SalesReport {
  id: string; ref: string; shopId: string; tokenId: string; holderId: string; contractId: string;
  /** YYYY-MM */
  month: string;
  lines: SalesReportLine[]; note?: string;
  status: "submitted" | "confirmed" | "disputed";
  submittedAt: string; submittedBy: string; decidedAt?: string; decisionNote?: string;
  /** The disputed report this one corrects. */
  replaces?: string;
}

export interface Signature { name: string; at: string; via: "ui" | "simulated" | "seed" | "instant"; }

export interface ContractSnapshot {
  store: { id: string; name: string; address: string; city: string; country: string; registration: string; ownerName: string };
  shelf: { tokenId: string; slot: number; label: string; count: number; spec: ShelfSpec; areaCm2: number; floorNote: string; categories: string[]; restrictions: string[] };
  holder: { id: string; name: string; kind: string; registration: string };
  terms: RentalTerms & {
    monthlyRent: number; start: string; end: string; paymentFrequency: "monthly";
    // Frozen from the listing at request time. Missing on contracts made before pricing models existed (= fixed).
    pricing?: PricingModel; salesSharePct?: number;
    /** InRaf's own monthly service fee, paid by the Token Holder to InRaf. Missing on contracts made before it existed (= none). */
    serviceFee?: ServiceFeeTerms;
  };
}

/**
 * The settings the InRaf team controls in the admin console. Amounts in EUR. `edition` 2 is the model of December 2026
 * (shop plans plus a placement fee); settings saved before it were in USD for the old model and are ignored.
 */
export interface PlatformPricing { feePct: number; minMonthly: number; firstContractFree: boolean; planPrices?: Partial<Record<PlanId, number>>; edition?: number; updatedAt?: string; updatedBy?: string }
export type PlanId = "starter" | "growth" | "professional";
/** A shop's InRaf plan, with the price agreed when it was chosen. */
export interface ShopPlan { id: PlanId; monthly: number; since: string }
/** One month of a shop's plan. Paid by the shop to InRaf. */
export interface PlanInvoice {
  id: string; ref: string; shopId: string; plan: PlanId; label: string; amount: number;
  /** Rentals in force on the first day of the month billed. */
  rentals: number; periodStart: string; dueDate: string; createdAt: string;
  reported?: { at: string; paidOn: string; method: string; reference: string };
  paidAt?: string; method?: string; reference?: string; receiptRef?: string;
  waived?: { at: string; reason: string };
  voidedAt?: string;
}
export type LaunchKind = "shop_interview" | "maker_interview" | "shop_score" | "maker_score" | "marketing_cost" | "other_cost";
/** Something the InRaf team logs for the Lisbon launch scorecard. `value`: 1/0 for "would pay", a score, or euros. */
export interface LaunchEntry { id: string; kind: LaunchKind; date: string; value?: number; note?: string; at: string; by: string }
/** The fee frozen into a contract version: the settings used and the resulting monthly amount (0 when waived). */
export interface ServiceFeeTerms { pct: number; minMonthly: number; monthly: number; waived: boolean }

/** One month of InRaf's service fee. Paid to InRaf, never to the shop, and kept apart from rent invoices. */
export interface ServiceFeeInvoice {
  id: string; ref: string; contractId: string; version: number; holderId: string; shopId: string;
  label: string; amount: number; dueDate: string;
  /** The maker told InRaf it has paid; the InRaf team then confirms receipt. */
  reported?: { at: string; paidOn: string; method: string; reference: string };
  paidAt?: string; method?: string; reference?: string; receiptRef?: string;
  waived?: { at: string; reason: string };
  voidedAt?: string;
}

export type VersionKind = "original" | "renewal" | "amendment" | "migrated";
export type VersionStatus = "awaiting" | "executed" | "superseded" | "void";

export interface ContractVersion {
  v: number; kind: VersionKind; createdAt: string; note?: string;
  snapshot: ContractSnapshot;
  adminApproval?: Signature;
  /** The Shop Owner's signature: issuing the formal rental offer for this version. */
  ownerSig?: Signature;
  /** The Token Holder's signature: accepting the offer. */
  holderSig?: Signature;
  /** The formal offer the Shop Owner issued to the Token Holder (absent on older versions). */
  offer?: { no: string; issuedAt: string; validUntil: string; fingerprint: string; /** agreement template edition (absent = 1) */ template?: number };
  /** The Token Holder's acceptance, and when both sides were sent their confirmation. */
  acceptance?: { name: string; at: string; fingerprint: string; confirmedAt?: string };
  status: VersionStatus;
}

/** Model A rents the shelf; model B (consignment) places products that the store sells for a commission. */
export type ContractModel = "rental" | "consignment";
/** One step of the negotiation before anyone signs: who proposed what. */
export interface ContractOffer { by: "holder" | "owner"; monthlyRent: number; months: number; sharePct: number; note?: string; at: string }

export interface Contract {
  id: string; ref: string; tokenId: string; shopId: string; holderId: string;
  versions: ContractVersion[];
  /** Absent on older contracts (= rental). */
  model?: ContractModel;
  /** Proposals and counter-proposals on the first version, oldest first. */
  offers?: ContractOffer[];
  /** What the maker said about their brand and products when asking. Pictures are kept apart (server/pictures.ts). */
  application?: Application;
  /** The shelf's condition and stock at the start and the end, recorded by one side and confirmed by the other. */
  handovers?: Partial<Record<HandoverPhase, Handover>>;
  /** What each side said about the other, after a real rental. */
  reviews?: { owner?: RentalReview; holder?: RentalReview };
  terminatedAt?: string; terminationReason?: string;
  createdAt: string;
}

export interface RentInvoice {
  id: string; ref: string; contractId: string; version: number; kind: "rent" | "deposit";
  label: string; amount: number; tax: number; total: number; dueDate: string;
  paidAt?: string; receiptRef?: string; voidedAt?: string; lateFee?: number;
  /** Paid outside InRaf: how and with what reference, as confirmed by the store owner. */
  method?: string; paymentRef?: string; lateFeeWaived?: boolean;
  /** The renter told the store it has paid; the store owner then confirms receipt. */
  reported?: { at: string; paidOn: string; method: string; reference: string };
  /** Security deposit given back after the agreement ended, with itemised deductions if any. */
  returned?: { at: string; amount: number; deductions: string; method: string; reference: string };
}

export type ListingStatus = "draft" | "pending" | "approved" | "rejected" | "active" | "inactive" | "removed";

/** Special shelf offers. "expiring": factory stock close to its expiry date, sold below its usual price.
 *  "flying": souvenirs from local makers that carry the place's culture, for visitors to take home. */
export type ListingOffer = "expiring" | "flying";

export interface Listing {
  id: string; tokenId: string; shopId: string; holderId: string;
  offer?: ListingOffer; wasPrice?: number; story?: string;
  name: string; sku: string; category: string; description: string;
  color: string; imageUrl?: string; origin: string;
  retail: number; cost: number; taxRate: number; batch: string; expiry?: string;
  initialQty: number; available: number; sold: number; returned: number;
  status: ListingStatus; statusNote?: string;
  createdAt: string; updatedAt: string; legacyRevenue?: number;
}

export type PaymentState = "authorized" | "captured" | "failed" | "cancelled" | "refunded";
export type PayoutState = "none" | "pending" | "processing" | "settled" | "failed" | "reversed";

export interface Order {
  id: string; ref: string; listingId: string; tokenId: string; shopId: string; holderId: string; contractId: string;
  productName: string; sku: string;
  qty: number; unit: number; subtotal: number; tax: number; taxRate: number; serviceFee: number; commission: number; gross: number; net: number;
  shopShare?: number; sharePct?: number; // store owner's cut under a share-of-sales contract (absent on older orders)
  payment: PaymentState; payout: PayoutState;
  simRef: string; customerLabel: string;
  createdAt: string; authorizedAt?: string; capturedAt?: string; failedAt?: string; cancelledAt?: string;
  payoutRequestedAt?: string; settledAt?: string; payoutFailedAt?: string; refundedAt?: string;
  stockDeducted: boolean;
  /** "till": the shopper paid at the store and the store recorded the sale. Absent on older (online) orders. */
  channel?: "online" | "till";
  /** How the store paid the maker for a till sale. */
  settlement?: { method: string; reference: string; by: string };
  /** Live mode: who placed the order (`u:<account>` or `v:<visitor>`). */
  buyerId?: string;
  refund?: { status: "requested" | "approved" | "rejected"; reason: string; requestedAt: string; decidedAt?: string; restocked?: boolean; note?: string };
}

export type LedgerType =
  | "authorization" | "authorization_failed" | "authorization_cancelled"
  | "capture_gross" | "tax_collected" | "platform_fee" | "holder_payable"
  | "payout_initiated" | "payout_settled" | "payout_failed"
  | "refund_gross" | "tax_reversed" | "platform_fee_reversed" | "holder_payable_reversed" | "payout_reversed" | "holder_recovery"
  | "rent_paid" | "deposit_paid" | "deposit_returned" | "till_sale"
  | "shop_share" | "shop_share_reversed" | "shop_payout_settled" | "shop_recovery"
  | "service_fee_paid"
  | "plan_paid";

export interface LedgerEntry {
  id: string; seq: number; at: string; type: LedgerType; amount: number; financial: boolean;
  orderId?: string; invoiceId?: string; contractId?: string;
  shopId: string; tokenId?: string; holderId: string; listingId?: string;
  memo: string;
}

export interface Notice {
  id: string; at: string; role: Role; title: string; body: string; link?: string; read: boolean;
  /** Live mode: the accounts this notice is for (admin notices go to every admin). Absent in the browser-only demo. */
  userIds?: string[];
}
export interface AuditEntry { id: string; at: string; actor: string; action: string; ref: string; detail: string; }

export interface State {
  schema: 2;
  role: Role;
  shops: Shop[]; tokens: Token[]; holders: Holder[];
  contracts: Contract[]; invoices: RentInvoice[];
  listings: Listing[]; orders: Order[]; ledger: LedgerEntry[];
  notifications: Notice[]; audit: AuditEntry[];
  saved: string[]; // shop ids on the viewer's wishlist
  /** Applications from the "I have a shop" journey: space, products and surplus stock offered to InRaf. */
  requests: OwnerRequest[];
  /** Requests to the store (restock, photos, counts...) and incidents (missing, damaged, disputes). */
  cases: OpsCase[];
  /** Incoming stock the maker sends to a store, and what the store received. */
  deliveries: Delivery[];
  /** Stock changes other than sales and refunds (which come from orders): restocks, receipts, count adjustments. */
  movements: StockMovement[];
  /** InRaf's monthly service fees owed by makers (Phase 0 revenue model, src/lib/pricing.ts). */
  serviceFees: ServiceFeeInvoice[];
  /** Monthly shop plans billed by InRaf (src/lib/billing.ts). */
  planInvoices: PlanInvoice[];
  /** The Lisbon launch log (src/lib/launch.ts). InRaf team only. */
  launch?: LaunchEntry[];
  /** Monthly sales reports from shops, per shelf (src/lib/marketplace.ts). */
  salesReports: SalesReport[];
  /** Fee settings from the admin console. Absent = the defaults in src/lib/pricing.ts. */
  pricing?: PlatformPricing;
  /** Admin on/off switches for new modules (src/lib/features.ts); missing means off. */
  features?: Partial<Record<import("./features").FeatureKey, import("./features").FeatureSetting>>;
  seq: number;
  offersSeeded?: string; // when the About to Expire / About to Fly samples were added
  airportsSeeded?: string; // when the airport shops for About to Fly Inside were added
  migratedFromV1?: string;
}

export type Result = { ok: true; id?: string } | { ok: false; error: string };

// ---------- "I have a shop" applications ----------
export type ShopStyle = "pt" | "hu" | "tr" | "eg" | "ae";
/** One display spot. `slots` holds a fixed number for every unit; the size is of one unit, in cm, checked by the owner. */
export interface ShopSpot { id: string; active: boolean; price: number; size: { w: number; h: number; d: number }; slots: number[] }
export interface Application {
  brand?: string; /** the maker's own business number */ registration?: string; /** how often they bring stock */ restock?: string;
  products?: { name: string; price?: number; category?: string; certificate?: Certificate }[];
}

export type VenueType = "street" | "mall" | "airport" | "hotel" | "factory" | "supermarket" | "cafe" | "other";
export type OfferKind = "rent" | "sell" | "surplus";
/** One display area the owner configured in the interactive scene (a wall shelf, a vitrine, a window...). */
export interface SpaceArea {
  /** Size of one unit in cm, checked by the owner. */
  size?: { w: number; h: number; d: number };
  id: string; label: string; kind: string; dims: string; units: number; price: number; active: boolean; mode: "rent" | "sell" }
export interface ProductItem { name: string; category: string; qty: number; price: number }
export interface SurplusItem {
  name: string; category: string; qty: number; originalPrice: number; price: number;
  /** ISO date. Required for food, drinks and beauty; expired stock is refused. */
  expiry?: string; made?: string;
  condition: "new" | "packaging" | "seasonal" | "discontinued" | "overstock";
  storage: "ambient" | "chilled" | "frozen"; handover: "collect" | "deliver" | "both";
}
export interface ServiceOffer { id: string; price: number }
export interface AirportDetails { terminal: string; zone: string; side: "airside" | "landside"; departures: boolean; format: string }
export interface OwnerRequest {
  id: string; ref: string; createdAt: string;
  status: "received" | "in-review" | "accepted" | "declined"; statusNote?: string;
  /** Live mode: the account that sent it. */
  userId?: string;
  venue: VenueType; offers: OfferKind[]; categories: string[]; otherCategory?: string;
  business: { name: string; type: string; country: string; city: string; address: string; contact: string; phone: string; email: string };
  spaces: SpaceArea[]; airport?: AirportDetails;
  products: ProductItem[]; surplus: SurplusItem[]; services: ServiceOffer[];
  terms: string;
  /** The shop listing created from it when the owner rents out space. */
  shopId?: string;
}

// ---------- remote store operations ----------
export type OpsKind = "task" | "incident";
export type OpsStatus = "submitted" | "received" | "in-progress" | "on-hold" | "awaiting-verification" | "completed" | "resolved" | "rejected" | "cancelled" | "escalated";
export type OpsActor = "holder" | "owner" | "admin";
export interface OpsEvent { at: string; by: OpsActor; byName: string; action: string; status?: OpsStatus; note?: string; photos?: string[] }
/** A physical stock count: what the system expected and what the store counted. */
export interface CountLine { listingId: string; name: string; expected: number; counted?: number }
export interface OpsCase {
  id: string; ref: string; kind: OpsKind; type: string;
  tokenId: string; shopId: string; holderId: string;
  listingId?: string; orderId?: string; deliveryId?: string;
  priority: "normal" | "urgent"; description: string; status: OpsStatus;
  createdAt: string; updatedAt: string;
  /** The store employee the owner says is handling it. */
  assignee?: string;
  events: OpsEvent[];
  /** Photos attached as evidence, with who added them and when. */
  evidence: { url: string; at: string; by: OpsActor; byName: string; caption?: string }[];
  count?: CountLine[];
  /** Set when the maker applies a completed count to their stock. */
  countAppliedAt?: string;
  resolution?: string;
}
export interface DeliveryLine { listingId: string; name: string; expected: number; received?: number; damaged?: number }
export interface Delivery {
  id: string; ref: string; tokenId: string; shopId: string; holderId: string;
  carrier?: string; tracking?: string; expectedOn?: string; note?: string;
  lines: DeliveryLine[];
  status: "expected" | "received" | "partial" | "cancelled";
  createdAt: string; receivedAt?: string; receivedBy?: string; receiptNote?: string; photos?: string[];
}
export interface StockMovement {
  id: string; at: string; listingId: string; tokenId: string; shopId: string; holderId: string;
  type: "restock" | "delivery-received" | "delivery-damaged" | "count-adjustment";
  /** Signed change to the units on the shelf (damaged units on arrival are recorded with 0 effect). */
  qty: number; units: number; ref?: string;
  by: OpsActor; byName: string; note?: string;
  /** Who the figure comes from: what the maker reported, what the store reported, or a physical count. */
  source: "maker-reported" | "store-reported" | "physical-count";
}
