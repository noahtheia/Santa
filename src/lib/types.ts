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
  error?: string;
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
    error: s.error,
  };
}
