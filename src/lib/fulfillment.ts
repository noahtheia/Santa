import { randomUUID } from "crypto";
import type { CostQuote } from "./pricing";
import type { ShippingAddress } from "./schema";
import type { GiftItem } from "./types";

/**
 * Fulfillment: actually buying the item and getting it to the recipient.
 * `goodyFulfillment` (src/lib/goody/fulfillment.ts) places real orders;
 * `mockFulfillment` below simulates them.
 */
export interface FulfillmentProvider {
  name: string;
  /** True when orders cost real money (e.g. Goody production). */
  live: boolean;
  /** The partner's exact price for sending this item to this address. */
  quote(opts: { item: GiftItem; shipTo: ShippingAddress }): Promise<CostQuote>;
  placeOrder(opts: {
    /** Our id for the order; used as the partner's idempotency key. */
    reference: string;
    item: GiftItem;
    shipTo: ShippingAddress;
    giftNote: string;
    /** Let the partner email the recipient order and shipping updates. */
    notifyRecipient: boolean;
  }): Promise<PlacedOrder>;
  /** Current state of a placed order, if the partner can report it. */
  getOrder?(orderId: string): Promise<OrderUpdate>;
}

export interface PlacedOrder {
  orderId: string;
  estimatedDelivery?: string;
}

/** Where an order is, in Santa's terms. canceled and refunded are final and trigger a refund. */
export type FulfillmentState = "processing" | "shipped" | "delivered" | "canceled" | "refunded";

export interface OrderUpdate {
  state: FulfillmentState;
  carrier?: string;
  /** ISO 8601 estimated delivery, when known. */
  eta?: string;
}

const MOCK_DELAY_MS = 1500;

function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from);
  while (days > 0) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) days--;
  }
  return d;
}

export const mockFulfillment: FulfillmentProvider = {
  name: "mock",
  live: false,
  async quote({ item }) {
    return {
      itemCents: item.priceCents,
      shippingCents: item.shippingCents,
      handlingCents: 0,
      taxCents: 0,
      totalCents: item.priceCents + item.shippingCents,
    };
  },
  async placeOrder({ item }) {
    await new Promise((r) => setTimeout(r, MOCK_DELAY_MS)); // feel like real shopping
    return {
      orderId: `mock_ord_${randomUUID().slice(0, 8)}`,
      estimatedDelivery:
        item.kind === "digital"
          ? "Delivered by email within the hour"
          : `Arrives by ${addBusinessDays(new Date(), 5).toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}`,
    };
  },
};
