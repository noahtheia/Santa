import type { OrderUpdate } from "./fulfillment";
import { refund } from "./payments";
import { fulfillmentByName } from "./providers";
import { getSanta, updateSanta } from "./store";
import type { SantaRecord } from "./types";

/** Don't ask the partner about the same order more often than this. */
const REFRESH_INTERVAL_MS = 60_000;
const REFRESH_TIMEOUT_MS = 5_000;

const PROGRESS = { processing: 0, shipped: 1, delivered: 2 } as const;

/**
 * Record what the fulfillment partner says about an order. Shipping progress
 * only moves forward. A canceled or refunded order refunds the customer, once.
 */
export async function applyOrderUpdate(id: string, update: OrderUpdate): Promise<SantaRecord | undefined> {
  const now = new Date().toISOString();

  if (update.state === "canceled" || update.state === "refunded") {
    // Claim the refund atomically so a webhook and a refresh can't both refund.
    const claimed = await updateSanta(id, (s) =>
      s.status === "ordered" && !s.refundedAt && s.fulfillment
        ? { refundedAt: now, fulfillment: { ...s.fulfillment, state: update.state, checkedAt: now } }
        : null,
    );
    if (!claimed) return getSanta(id);

    let message =
      update.state === "refunded"
        ? "The store refunded this order, so it won't arrive."
        : "The store canceled this order before it shipped.";
    if (claimed.chargeId) {
      try {
        await refund(claimed.chargeId);
        message += " Your card has been refunded.";
      } catch (err) {
        console.error(`[santa ${id}] refund of ${claimed.chargeId} after ${update.state} failed:`, err);
        message += " We couldn't refund your card automatically; please contact support.";
      }
    }
    return updateSanta(id, () => ({ status: "failed", error: message }));
  }

  const state = update.state;
  return updateSanta(id, (s) => {
    if (s.status !== "ordered" || !s.fulfillment) return null;
    const current = s.fulfillment.state;
    const moveForward = current in PROGRESS && PROGRESS[state] >= PROGRESS[current as keyof typeof PROGRESS];
    return {
      fulfillment: {
        ...s.fulfillment,
        state: moveForward ? state : current,
        carrier: update.carrier ?? s.fulfillment.carrier,
        eta: update.eta ?? s.fulfillment.eta,
        checkedAt: now,
      },
    };
  });
}

/**
 * Ask the partner for news on an order that's still on its way. Used when the
 * status page loads, so tracking works even without webhooks (e.g. locally).
 * Never throws: on any problem, the stored record is returned as is.
 */
export async function refreshFulfillment(santa: SantaRecord): Promise<SantaRecord> {
  const info = santa.fulfillment;
  if (santa.status !== "ordered" || !santa.orderId || !info || info.state === "delivered") return santa;
  if (info.checkedAt && Date.now() - Date.parse(info.checkedAt) < REFRESH_INTERVAL_MS) return santa;
  const provider = fulfillmentByName(info.provider);
  if (!provider?.getOrder) return santa;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const update = await Promise.race([
      provider.getOrder(santa.orderId),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timed out")), REFRESH_TIMEOUT_MS);
      }),
    ]);
    return (await applyOrderUpdate(santa.id, update)) ?? santa;
  } catch (err) {
    console.warn(`[santa ${santa.id}] couldn't refresh order ${santa.orderId}:`, (err as Error).message);
    return santa;
  } finally {
    clearTimeout(timer);
  }
}
