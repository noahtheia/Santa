import type { FulfillmentState } from "./fulfillment";
import type { PriceBreakdown } from "./pricing";
import type { PaymentInput, RecipientProfile, ShippingAddress } from "./schema";

export type GiftKind = "physical" | "digital";

export interface GiftItem {
  id: string;
  title: string;
  description: string;
  priceCents: number;
  shippingCents: number;
  kind: GiftKind;
  tags: string[];
  /** Variant names to order (e.g. a flavor), when the product needs them. */
  variants?: string[];
  /** US states this item can't ship to. */
  restrictedStates?: string[];
}

export type SantaStatus =
  | "pending" // created, waiting for Santa to start shopping
  | "shopping" // picking a gift, charging, and placing the order
  | "ordered" // order placed with the fulfillment provider
  | "failed"; // something went wrong; see `error`

export interface GiftPick {
  item: GiftItem;
  reason: string;
  giftNote: string;
  pickedBy: "claude" | "heuristic";
}

export interface SantaRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: SantaStatus;
  recipient: RecipientProfile;
  budgetCents: number;
  shipTo: ShippingAddress;
  message: string;
  surprise: boolean;
  payment: PaymentInput;
  pick?: GiftPick;
  chargeId?: string;
  /** Set once the card has been charged. */
  price?: PriceBreakdown;
  orderId?: string;
  estimatedDelivery?: string;
  /** Tracking for a placed order. */
  fulfillment?: FulfillmentInfo;
  /** Set once a refund for a canceled or refunded order has been claimed, so it happens once. */
  refundedAt?: string;
  error?: string;
}

export interface FulfillmentInfo {
  /** The provider the order was placed with ("goody" or "mock"). */
  provider: string;
  state: FulfillmentState;
  carrier?: string;
  /** ISO 8601 estimated delivery from the partner. */
  eta?: string;
  /** Last time the partner was asked about this order. */
  checkedAt?: string;
}

/** What the status page and GET API expose: no street address, no payment ids. */
export interface PublicSanta {
  id: string;
  status: SantaStatus;
  recipientName: string;
  shipToCityState: string;
  budgetCents: number;
  surprise: boolean;
  gift?: {
    title: string;
    description: string;
    reason: string;
    giftNote: string;
    pickedBy: GiftPick["pickedBy"];
  };
  price?: PriceBreakdown;
  orderId?: string;
  estimatedDelivery?: string;
  shipping?: { state: FulfillmentState; carrier?: string; eta?: string };
  error?: string;
}

export function toPublicSanta(s: SantaRecord): PublicSanta {
  return {
    id: s.id,
    status: s.status,
    recipientName: s.recipient.name,
    shipToCityState: `${s.shipTo.city}, ${s.shipTo.state}`,
    budgetCents: s.budgetCents,
    surprise: s.surprise,
    gift: s.pick && {
      title: s.pick.item.title,
      description: s.pick.item.description,
      reason: s.pick.reason,
      giftNote: s.pick.giftNote,
      pickedBy: s.pick.pickedBy,
    },
    price: s.price,
    orderId: s.orderId,
    estimatedDelivery: s.estimatedDelivery,
    shipping: s.fulfillment && {
      state: s.fulfillment.state,
      carrier: s.fulfillment.carrier,
      eta: s.fulfillment.eta,
    },
    error: s.error,
  };
}
