import { NoGiftFitsError, pickGift } from "./gifts/picker";
import { charge, PaymentError, paymentMode, paymentsLive, refund } from "./payments";
import { priceForQuote, SERVICE_FEE_LABEL, type PriceBreakdown } from "./pricing";
import { getFulfillment } from "./providers";
import { updateSanta } from "./store";
import type { GiftPick, SantaRecord } from "./types";

/** How many gifts to get live quotes for before giving up on the budget. */
const MAX_QUOTES = 3;

/** A setup problem; its message is safe to show. */
class SetupError extends Error {}

/**
 * The whole Secret Santa run: pick a gift, get the partner's exact price,
 * charge the card, place the order. Refunds if anything fails after charging.
 * Safe to call more than once: only a "pending" santa is picked up.
 */
export async function runSecretSanta(id: string): Promise<void> {
  const santa = await updateSanta(id, (s) => (s.status === "pending" ? { status: "shopping" } : null));
  if (!santa) return;

  const provider = getFulfillment();
  let chargeId: string | undefined;
  try {
    if (provider.live && paymentMode() === "mock") {
      // Never place real orders without charging for them.
      console.error(`[santa ${id}] live fulfillment (${provider.name}) is on but payments are in test mode`);
      throw new SetupError("Santa isn't set up to take payments yet, so nothing was ordered.");
    }
    if (!provider.live && paymentsLive()) {
      // And never take real money for a test order that will never ship.
      console.error(`[santa ${id}] live Stripe key with test fulfillment (${provider.name})`);
      throw new SetupError("Santa's store isn't open yet, so your card wasn't charged.");
    }

    const { pick, price } = await pickWithinBudget(santa);
    await updateSanta(id, () => ({ pick }));

    chargeId = (
      await charge({
        payment: santa.payment,
        amountCents: price.totalCents,
        description: `Secret Santa gift: ${pick.item.title} (incl. ${SERVICE_FEE_LABEL} service fee)`,
        idempotencyKey: `santa-${id}-charge`,
        // Shows up on the payment in the Stripe dashboard, so costs and the fee are easy to reconcile.
        metadata: {
          santaId: id,
          itemId: pick.item.id,
          fulfillment: provider.name,
          itemCents: String(price.itemCents),
          shippingCents: String(price.shippingCents),
          handlingCents: String(price.handlingCents ?? 0),
          taxCents: String(price.taxCents ?? 0),
          serviceFeeCents: String(price.serviceFeeCents),
        },
      })
    ).chargeId;
    await updateSanta(id, () => ({ chargeId, price }));

    const order = await provider.placeOrder({
      reference: id,
      item: pick.item,
      shipTo: santa.shipTo,
      giftNote: pick.giftNote,
      // Order emails would spoil a gift someone is keeping a surprise from themselves.
      notifyRecipient: santa.shipTo.email !== "" && !(santa.surprise && santa.recipient.relationship === "myself"),
    });
    await updateSanta(id, () => ({
      status: "ordered",
      orderId: order.orderId,
      estimatedDelivery: order.estimatedDelivery,
      fulfillment: { provider: provider.name, state: "processing", checkedAt: new Date().toISOString() },
    }));
  } catch (err) {
    const safe = err instanceof NoGiftFitsError || err instanceof PaymentError || err instanceof SetupError;
    let message = safe ? err.message : "Something went wrong while Santa was shopping.";
    if (!safe) console.error(`[santa ${id}] run failed:`, err);
    if (chargeId) {
      try {
        await refund(chargeId);
        message += " Your card has been refunded.";
      } catch (refundErr) {
        console.error(`[santa ${id}] refund of ${chargeId} failed:`, refundErr);
        message += " We couldn't refund your card automatically; please contact support.";
      }
    }
    await updateSanta(id, () => ({ status: "failed", error: message }));
  }
}

/**
 * Pick a gift, then check the partner's live price (tax and fees included)
 * against the budget. If it comes in over, rule it out and pick again.
 */
async function pickWithinBudget(santa: SantaRecord): Promise<{ pick: GiftPick; price: PriceBreakdown }> {
  const provider = getFulfillment();
  const excludeIds: string[] = [];
  for (let attempt = 1; attempt <= MAX_QUOTES; attempt++) {
    const pick = await pickGift({
      recipient: santa.recipient,
      budgetCents: santa.budgetCents,
      message: santa.message,
      hasEmail: santa.shipTo.email !== "",
      shipState: santa.shipTo.state,
      excludeIds,
    });
    const price = priceForQuote(await provider.quote({ item: pick.item, shipTo: santa.shipTo }));
    if (price.totalCents <= santa.budgetCents) return { pick, price };
    excludeIds.push(pick.item.id);
  }
  throw new NoGiftFitsError(
    "Santa couldn't find a gift that fits this budget once shipping, tax and the service fee are included. Try a larger budget.",
  );
}
