import { randomUUID } from "crypto";
import Stripe from "stripe";
import type { PaymentInput } from "./schema";

/**
 * Payments: the user saves a card once (a Stripe SetupIntent), and the server
 * charges it off-session for the gift Santa picks plus the service fee (see
 * pricing.ts) — never more than the budget. Charges land in the Stripe
 * account that owns STRIPE_SECRET_KEY.
 *
 * Without Stripe keys the app runs in "mock" mode and no money moves.
 */

export class PaymentError extends Error {}

export type PaymentMode = "mock" | "stripe";

export function paymentMode(): PaymentMode {
  return process.env.STRIPE_SECRET_KEY && process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
    ? "stripe"
    : "mock";
}

/** True when the Stripe key moves real money (a live key, not a test key). */
export function paymentsLive(): boolean {
  return paymentMode() === "stripe" && /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? "");
}

let stripe: Stripe | undefined;
function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new PaymentError("Stripe is not configured.");
  stripe ??= new Stripe(key);
  return stripe;
}

const idOf = (v: string | { id: string } | null | undefined) =>
  typeof v === "string" ? v : v?.id;

/** Step 1 (wizard): create a customer and a SetupIntent the browser confirms with the card. */
export async function createSetupIntent(): Promise<{ clientSecret: string; customerId: string }> {
  const s = getStripe();
  const customer = await s.customers.create({ description: "Secret Santa shopper" });
  const setupIntent = await s.setupIntents.create({
    customer: customer.id,
    usage: "off_session",
    // No redirect-based methods: they would navigate away mid-wizard and lose its state.
    automatic_payment_methods: { enabled: true, allow_redirects: "never" },
  });
  if (!setupIntent.client_secret) throw new PaymentError("Stripe returned no client secret.");
  return { clientSecret: setupIntent.client_secret, customerId: customer.id };
}

/** Step 2 (submit): confirm the card really was saved, and return its payment method. */
export async function verifyPaymentSetup(payment: PaymentInput): Promise<string | undefined> {
  const mode = paymentMode();
  if (payment.mode !== mode) {
    throw new PaymentError(
      mode === "stripe" ? "Please add a card before continuing." : "Card payments aren't enabled yet.",
    );
  }
  if (payment.mode === "mock") return undefined;

  const setupIntent = await getStripe().setupIntents.retrieve(payment.setupIntentId);
  const paymentMethod = idOf(setupIntent.payment_method);
  if (
    setupIntent.status !== "succeeded" ||
    idOf(setupIntent.customer) !== payment.customerId ||
    !paymentMethod
  ) {
    throw new PaymentError("Your card hasn't been confirmed yet. Please try again.");
  }
  return paymentMethod;
}

/** Step 3 (Santa shops): charge the saved card for the chosen gift. */
export async function charge(opts: {
  payment: PaymentInput;
  amountCents: number;
  description: string;
  idempotencyKey: string;
  metadata: Record<string, string>;
}): Promise<{ chargeId: string }> {
  const { payment, amountCents, description, idempotencyKey, metadata } = opts;
  if (payment.mode === "mock") return { chargeId: `mock_pi_${randomUUID().slice(0, 8)}` };

  const paymentMethod = await verifyPaymentSetup(payment);
  try {
    const intent = await getStripe().paymentIntents.create(
      {
        amount: amountCents,
        currency: "usd",
        customer: payment.customerId,
        payment_method: paymentMethod,
        off_session: true,
        confirm: true,
        description,
        metadata,
      },
      { idempotencyKey },
    );
    if (intent.status !== "succeeded") {
      throw new PaymentError(`The payment didn't go through (status: ${intent.status}).`);
    }
    return { chargeId: intent.id };
  } catch (err) {
    if (err instanceof Stripe.errors.StripeCardError) {
      throw new PaymentError(`Your card was declined: ${err.message}`);
    }
    throw err;
  }
}

export async function refund(chargeId: string): Promise<void> {
  if (chargeId.startsWith("mock_")) return;
  // Keyed on the charge, so a retried or duplicate refund is a no-op instead of an error.
  await getStripe().refunds.create({ payment_intent: chargeId }, { idempotencyKey: `refund-${chargeId}` });
}
