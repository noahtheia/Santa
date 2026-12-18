import type { GiftItem } from "./types";

/**
 * Pricing: customers pay what Santa spends (item, shipping, and any handling
 * fee and sales tax the fulfillment partner charges) plus a service fee.
 *
 * The whole charge lands in the Stripe account whose keys the app runs with;
 * the fee is what's left there after paying the fulfillment partner for the gift.
 *
 * The budget is an all-in cap: item + shipping + fee never exceeds it.
 */

/** Service fee in basis points: 500 = 5%. Change it here; the UI copy follows. */
export const SERVICE_FEE_BPS = 500;
export const SERVICE_FEE_LABEL = `${SERVICE_FEE_BPS / 100}%`;

export interface PriceBreakdown {
  itemCents: number;
  shippingCents: number;
  /** The fulfillment partner's processing fee. Absent on older records. */
  handlingCents?: number;
  /** Sales tax charged by the fulfillment partner. Absent on older records. */
  taxCents?: number;
  serviceFeeCents: number;
  totalCents: number;
}

/** What the fulfillment partner will charge Santa for one gift, in cents. */
export interface CostQuote {
  itemCents: number;
  shippingCents: number;
  handlingCents: number;
  taxCents: number;
  /** Everything Santa pays the partner. */
  totalCents: number;
}

/** The fee on what Santa spends, rounded to the nearest cent. */
export function serviceFeeCents(subtotalCents: number): number {
  return Math.round((subtotalCents * SERVICE_FEE_BPS) / 10_000);
}

export function priceFor(item: Pick<GiftItem, "priceCents" | "shippingCents">): PriceBreakdown {
  const subtotal = item.priceCents + item.shippingCents;
  const fee = serviceFeeCents(subtotal);
  return {
    itemCents: item.priceCents,
    shippingCents: item.shippingCents,
    serviceFeeCents: fee,
    totalCents: subtotal + fee,
  };
}

/** The customer's price for a quoted gift: everything Santa pays the partner, plus the fee on it. */
export function priceForQuote(quote: CostQuote): PriceBreakdown {
  const fee = serviceFeeCents(quote.totalCents);
  return {
    itemCents: quote.itemCents,
    shippingCents: quote.shippingCents,
    handlingCents: quote.handlingCents,
    taxCents: quote.taxCents,
    serviceFeeCents: fee,
    totalCents: quote.totalCents + fee,
  };
}

/** The most Santa can spend (before the fee) so the total with the fee stays within budget. */
export function maxSubtotalWithinBudget(budgetCents: number): number {
  let subtotal = Math.floor((budgetCents * 10_000) / (10_000 + SERVICE_FEE_BPS));
  // Rounding the fee can push the estimate a cent either way; settle on the exact answer.
  while (subtotal > 0 && subtotal + serviceFeeCents(subtotal) > budgetCents) subtotal--;
  while (subtotal + 1 + serviceFeeCents(subtotal + 1) <= budgetCents) subtotal++;
  return subtotal;
}
