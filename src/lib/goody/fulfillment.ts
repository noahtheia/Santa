import type { FulfillmentProvider, FulfillmentState, OrderUpdate } from "../fulfillment";
import type { ShippingAddress } from "../schema";
import type { GiftItem } from "../types";
import {
  getGoodyClient,
  goodyEnv,
  GoodyError,
  type GoodyCart,
  type GoodyClient,
  type GoodyOrder,
  type GoodyRecipient,
} from "./client";

/**
 * Orders through Goody's Commerce API with the Direct Send method: Goody ships
 * straight to the address the customer entered. Payment comes from the
 * prefunded Commerce account ("stored value"); the customer was already charged
 * through Stripe.
 */

/** Shown as the sender, so the gift stays anonymous. */
export const FROM_NAME = "Your Secret Santa";

/** Goody's drawdown account for Commerce API partners who collect payment themselves. */
const STORED_VALUE = "COMMERCE_STORED_VALUE";

export function splitName(name: string): { first: string; last?: string } {
  const [first, ...rest] = name.trim().split(/\s+/);
  return { first, last: rest.join(" ") || undefined };
}

export function recipientFor(shipTo: ShippingAddress, includeEmail: boolean): GoodyRecipient {
  const { first, last } = splitName(shipTo.name);
  return {
    first_name: first,
    last_name: last,
    email: includeEmail && shipTo.email ? shipTo.email : undefined,
    mailing_address: {
      first_name: first,
      last_name: last,
      address_1: shipTo.line1,
      address_2: shipTo.line2 || null,
      city: shipTo.city,
      state: shipTo.state,
      postal_code: shipTo.postalCode,
      country: "US",
    },
  };
}

export function cartFor(item: GiftItem): GoodyCart {
  return {
    items: [{ product_id: item.id, quantity: 1, ...(item.variants?.length ? { variants: item.variants } : {}) }],
  };
}

const STATE_FOR_STATUS: Record<string, FulfillmentState> = {
  shipped: "shipped",
  delivered: "delivered",
  failed: "canceled",
  canceled: "canceled",
};

/** Map a Goody order (and the webhook event, if any) to Santa's view of it. */
export function orderUpdateFrom(order: GoodyOrder, eventType?: string): OrderUpdate {
  const state: FulfillmentState =
    eventType === "order.refunded"
      ? "refunded"
      : eventType === "order.canceled"
        ? "canceled"
        : (STATE_FOR_STATUS[order.status] ?? "processing");
  const shipment = order.shipments?.find((s) => s.delivery_eta || s.tracking_carrier) ?? order.shipments?.[0];
  return {
    state,
    carrier: shipment?.tracking_carrier ?? undefined,
    eta: shipment?.delivery_eta ?? undefined,
  };
}

// A digital greeting card is required for a message. Pick one once per process.
let cardPromise: Promise<string | undefined> | undefined;
function greetingCardId(client: GoodyClient): Promise<string | undefined> {
  if (process.env.GOODY_CARD_ID) return Promise.resolve(process.env.GOODY_CARD_ID);
  cardPromise ??= client
    .listCards()
    .then((cards) => {
      const festive = cards.find((c) => c.occasions?.some((o) => /holiday|christmas|season/i.test(o)));
      return (festive ?? cards[0])?.id;
    })
    .catch((err) => {
      cardPromise = undefined;
      console.warn("[goody] couldn't list greeting cards; sending without a message", err);
      return undefined;
    });
  return cardPromise;
}

export function createGoodyFulfillment(clientFactory: () => GoodyClient = getGoodyClient): FulfillmentProvider {
  return {
    name: "goody",
    get live() {
      return goodyEnv() === "production";
    },

    async quote({ item, shipTo }) {
      const price = await clientFactory().priceOrderBatch({
        send_method: "direct_send",
        recipients: [recipientFor(shipTo, false)],
        cart: cartFor(item),
      });
      const { cart, total } = price;
      // With an address Goody calculates the tax; otherwise use its high estimate.
      const taxCents = total?.est_tax_calculated ?? cart.price_est_tax_high;
      const totalCents = Math.max(total?.est_total_calculated ?? cart.price_est_total_high, cart.price_pre_tax + taxCents);
      return {
        itemCents: cart.price_product,
        shippingCents: cart.price_shipping,
        handlingCents: cart.price_processing_fee,
        taxCents,
        totalCents,
      };
    },

    async placeOrder({ reference, item, shipTo, giftNote, notifyRecipient }) {
      const client = clientFactory();
      const customerReferenceId = `santa-${reference}`;
      const cardId = await greetingCardId(client);

      let batch;
      try {
        batch = await client.createOrderBatch({
          from_name: FROM_NAME,
          send_method: "direct_send",
          recipients: [recipientFor(shipTo, notifyRecipient)],
          cart: cartFor(item),
          payment_method_id: process.env.GOODY_PAYMENT_METHOD_ID || STORED_VALUE,
          customer_reference_id: customerReferenceId,
          notifications_enabled: notifyRecipient,
          ...(cardId && giftNote ? { card_id: cardId, message: giftNote } : {}),
        });
      } catch (err) {
        // The request may have gone through (timeout, 5xx) or already exist: Goody's
        // documented recovery is to look the batch up by our reference.
        const maybeExists =
          err instanceof GoodyError && (err.uncertain || /reference|already|duplicate/i.test(err.message));
        if (!maybeExists) throw err;
        batch = await client.findOrderBatchByReference(customerReferenceId);
        if (!batch) throw err;
      }

      const order = batch.orders_preview?.[0];
      if (!order) {
        throw new GoodyError(`Goody order batch ${batch.id} has no order yet (send_status ${batch.send_status})`, 200);
      }
      return { orderId: order.id };
    },

    async getOrder(orderId) {
      return orderUpdateFrom(await clientFactory().getOrder(orderId));
    },
  };
}

export const goodyFulfillment = createGoodyFulfillment();
