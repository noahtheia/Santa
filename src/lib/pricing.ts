import type { GiftItem } from "./types";

/**
 * Pricing: customers pay what Santa spends (item + shipping) plus a service fee.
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
  serviceFeeCents: number;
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

/** The most Santa can spend on item + shipping so the total with the fee stays within budget. */
export function maxSubtotalWithinBudget(budgetCents: number): number {
  let subtotal = Math.floor((budgetCents * 10_000) / (10_000 + SERVICE_FEE_BPS));
  // Rounding the fee can push the estimate a cent either way; settle on the exact answer.
  while (subtotal > 0 && subtotal + serviceFeeCents(subtotal) > budgetCents) subtotal--;
  while (subtotal + 1 + serviceFeeCents(subtotal + 1) <= budgetCents) subtotal++;
  return subtotal;
}
