import { randomUUID } from "crypto";
import type { ShippingAddress } from "./schema";
import type { GiftItem } from "./types";

/**
 * Fulfillment: actually buying the item and getting it to the recipient.
 * Replace the mock with a partner that can place orders by API.
 */
export interface FulfillmentProvider {
  name: string;
  placeOrder(opts: {
    reference: string;
    item: GiftItem;
    shipTo: ShippingAddress;
    giftNote: string;
  }): Promise<{ orderId: string; estimatedDelivery?: string }>;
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

export function getFulfillment(): FulfillmentProvider {
  return mockFulfillment;
}
