"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
// The `pure` entry only fetches Stripe.js when loadStripe() is called, so test mode never loads it.
import type { Stripe } from "@stripe/stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import { useEffect, useState } from "react";
import type { PaymentMode } from "@/lib/payments";
import { SERVICE_FEE_LABEL } from "@/lib/pricing";
import type { PaymentInput } from "@/lib/schema";
import { Button, formatUsd } from "../ui";
import type { Errors } from "./draft";

let stripePromise: Promise<Stripe | null> | undefined;
const getStripe = (publishableKey: string) => (stripePromise ??= loadStripe(publishableKey));

export function PaymentStep({
  mode,
  publishableKey,
  payment,
  budgetCents,
  onChange,
  errors,
}: {
  mode: PaymentMode;
  publishableKey?: string;
  payment: PaymentInput | null;
  budgetCents: number;
  onChange: (payment: PaymentInput | null) => void;
  errors: Errors;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-bold text-ink">Give Santa a card</h2>
        <p className="mt-1 text-ink-muted">
          Your card is saved now and charged once Santa picks the gift: up to{" "}
          <strong className="text-ink">{formatUsd(budgetCents)}</strong>: the gift and shipping, plus a{" "}
          {SERVICE_FEE_LABEL} service fee.
        </p>
      </div>

      {mode === "mock" || !publishableKey ? (
        <div className="rounded-2xl border border-gold/40 bg-gold/10 p-5 text-sm leading-6 text-ink">
          <p className="font-semibold">Test mode: no card needed.</p>
          <p>
            Stripe keys aren&apos;t configured, so nothing will be charged. Add them to{" "}
            <code className="rounded bg-white/70 px-1">.env.local</code> to take real payments.
          </p>
        </div>
      ) : payment?.mode === "stripe" ? (
        <div className="flex items-center justify-between rounded-2xl border border-pine/20 bg-pine-light p-5">
          <p className="font-medium text-pine">Card saved. You&apos;re all set.</p>
          <Button variant="ghost" type="button" onClick={() => onChange(null)}>
            Use a different card
          </Button>
        </div>
      ) : (
        <StripeCardSetup publishableKey={publishableKey} onSaved={onChange} />
      )}

      {errors.payment && (
        <p className="text-sm text-santa-red" role="alert">
          {errors.payment}
        </p>
      )}
    </div>
  );
}

function StripeCardSetup({
  publishableKey,
  onSaved,
}: {
  publishableKey: string;
  onSaved: (payment: PaymentInput) => void;
}) {
  const [setup, setSetup] = useState<{ clientSecret: string; customerId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/payments/setup-intent", { method: "POST" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Couldn't start card setup");
        return data as { clientSecret: string; customerId: string };
      })
      .then((data) => !cancelled && setSetup(data))
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p className="text-sm text-santa-red">{error}</p>;
  if (!setup) return <p className="text-sm text-ink-muted">Loading secure card form…</p>;

  return (
    <Elements
      stripe={getStripe(publishableKey)}
      options={{
        clientSecret: setup.clientSecret,
        appearance: { theme: "stripe", variables: { colorPrimary: "#1d4d3a", borderRadius: "12px" } },
      }}
    >
      <CardForm customerId={setup.customerId} onSaved={onSaved} />
    </Elements>
  );
}

function CardForm({
  customerId,
  onSaved,
}: {
  customerId: string;
  onSaved: (payment: PaymentInput) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    const result = await stripe.confirmSetup({ elements, redirect: "if_required" });
    setBusy(false);
    if (result.error) {
      setError(result.error.message ?? "Your card couldn't be saved.");
    } else if (result.setupIntent.status === "succeeded") {
      onSaved({ mode: "stripe", customerId, setupIntentId: result.setupIntent.id });
    } else {
      setError(`Card setup didn't finish (status: ${result.setupIntent.status}).`);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-ink/10 bg-white p-5">
      <PaymentElement />
      {error && (
        <p className="text-sm text-santa-red" role="alert">
          {error}
        </p>
      )}
      <Button type="button" onClick={save} disabled={!stripe || busy} className="self-start">
        {busy ? "Saving…" : "Save card"}
      </Button>
    </div>
  );
}
