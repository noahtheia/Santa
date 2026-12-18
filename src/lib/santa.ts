import { getFulfillment } from "./fulfillment";
import { NoGiftFitsError, pickGift } from "./gifts/picker";
import { charge, PaymentError, refund } from "./payments";
import { priceFor, SERVICE_FEE_LABEL } from "./pricing";
import { updateSanta } from "./store";

/**
 * The whole Secret Santa run: pick a gift, charge the card, place the order.
 * Safe to call more than once: only a "pending" santa is picked up.
 */
export async function runSecretSanta(id: string): Promise<void> {
  const santa = await updateSanta(id, (s) => (s.status === "pending" ? { status: "shopping" } : null));
  if (!santa) return;

  let chargeId: string | undefined;
  try {
    const pick = await pickGift({
      recipient: santa.recipient,
      budgetCents: santa.budgetCents,
      message: santa.message,
      hasEmail: santa.shipTo.email !== "",
    });
    // Item + shipping + service fee. Checked against the budget again before any money moves.
    const price = priceFor(pick.item);
    if (price.totalCents > santa.budgetCents) throw new Error(`Pick ${pick.item.id} exceeds the budget`);
    await updateSanta(id, () => ({ pick }));

    chargeId = (
      await charge({
        payment: santa.payment,
        amountCents: price.totalCents,
        description: `Secret Santa gift: ${pick.item.title} (incl. ${SERVICE_FEE_LABEL} service fee)`,
        idempotencyKey: `santa-${id}-charge`,
        // Shows up on the payment in the Stripe dashboard, so the fee is easy to reconcile.
        metadata: {
          santaId: id,
          itemId: pick.item.id,
          itemCents: String(price.itemCents),
          shippingCents: String(price.shippingCents),
          serviceFeeCents: String(price.serviceFeeCents),
        },
      })
    ).chargeId;
    await updateSanta(id, () => ({ chargeId, price }));

    const order = await getFulfillment().placeOrder({
      reference: id,
      item: pick.item,
      shipTo: santa.shipTo,
      giftNote: pick.giftNote,
    });
    await updateSanta(id, () => ({
      status: "ordered",
      orderId: order.orderId,
      estimatedDelivery: order.estimatedDelivery,
    }));
  } catch (err) {
    let message =
      err instanceof NoGiftFitsError || err instanceof PaymentError
        ? err.message
        : "Something went wrong while Santa was shopping.";
    if (!(err instanceof NoGiftFitsError || err instanceof PaymentError)) {
      console.error(`[santa ${id}] run failed:`, err);
    }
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
