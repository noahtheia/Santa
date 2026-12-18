import { getFulfillment } from "./fulfillment";
import { totalCents } from "./gifts/catalog";
import { NoGiftFitsError, pickGift } from "./gifts/picker";
import { charge, PaymentError, refund } from "./payments";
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
    const total = totalCents(pick.item);
    if (total > santa.budgetCents) throw new Error(`Pick ${pick.item.id} exceeds the budget`);
    await updateSanta(id, () => ({ pick }));

    chargeId = (
      await charge({
        payment: santa.payment,
        amountCents: total,
        description: `Secret Santa gift: ${pick.item.title}`,
        idempotencyKey: `santa-${id}-charge`,
        metadata: { santaId: id, itemId: pick.item.id },
      })
    ).chargeId;
    await updateSanta(id, () => ({ chargeId, totalCents: total }));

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
