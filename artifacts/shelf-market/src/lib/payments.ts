/**
 * How money moves on the live site. InRaf doesn't hold or move money yet: rent and deposits are paid directly to the
 * store owner, shoppers pay at the store's till, and the store pays each maker its share. InRaf records every payment,
 * sale and settlement so both sides see the same figures. Set ONLINE_PAYMENTS once a licensed payment provider is
 * connected; the browser demo (no backend) keeps its simulated checkout either way.
 */
import { msg } from "../i18n/core";
export const ONLINE_PAYMENTS = false;
export const PAYMENT_METHODS = [msg("Bank transfer"), msg("Cash"), msg("Card at the store"), msg("Mobile wallet"), msg("Cheque"), msg("Other")] as const;
/** Days after the end of each month by which the store pays makers for that month's till sales (agreement clause 10). */
export const SETTLEMENT_DAYS = 7;
