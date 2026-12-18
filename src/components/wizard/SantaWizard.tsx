"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PaymentMode } from "@/lib/payments";
import { Button, Card, cx, GiftIcon } from "../ui";
import { BudgetStep } from "./BudgetStep";
import { DeliveryStep } from "./DeliveryStep";
import { budgetCents, emptyDraft, STEPS, toRequest, validateStep, type Draft, type Errors } from "./draft";
import { PaymentStep } from "./PaymentStep";
import { RecipientStep } from "./RecipientStep";
import { ReviewStep } from "./ReviewStep";
import type { SocialConfig } from "./SocialPanel";

export function SantaWizard({
  paymentMode,
  publishableKey,
  social,
}: {
  paymentMode: PaymentMode;
  publishableKey?: string;
  social: SocialConfig;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(() =>
    emptyDraft(paymentMode === "mock" ? { mode: "mock" } : null),
  );
  // Errors are derived from the draft, so they disappear as soon as a field is fixed.
  // They're only shown once the user has tried to leave the step.
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isLast = step === STEPS.length - 1;
  const errors: Errors = showErrors ? validateStep(step, draft) : {};

  function goTo(target: number) {
    // Moving forward requires every step in between to be valid.
    for (let s = step; s < target; s++) {
      if (Object.keys(validateStep(s, draft)).length > 0) {
        setStep(s);
        setShowErrors(true);
        return;
      }
    }
    setShowErrors(false);
    if (STEPS[target] === "Delivery") {
      // Prefill the shipping name with the recipient's name.
      setDraft((d) => (d.shipTo.name ? d : { ...d, shipTo: { ...d.shipTo, name: d.recipient.name } }));
    }
    setStep(target);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/santas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toRequest(draft)),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong");
      router.push(`/santa/${data.id}`);
    } catch (err) {
      setSubmitError((err as Error).message);
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-6 pb-16">
      <nav aria-label="Progress" className="mb-6">
        <ol className="flex items-center gap-2">
          {STEPS.map((label, i) => (
            <li key={label} className="flex flex-1 flex-col gap-2">
              <button
                type="button"
                onClick={() => goTo(i)}
                disabled={i > step}
                aria-current={i === step ? "step" : undefined}
                className="flex flex-col gap-2 text-left disabled:cursor-default"
              >
                <span
                  className={cx(
                    "h-1.5 rounded-full transition-colors",
                    i <= step ? "bg-santa-red" : "bg-ink/10",
                  )}
                />
                <span
                  className={cx(
                    "hidden text-xs font-medium sm:block",
                    i === step ? "text-ink" : "text-ink-muted",
                  )}
                >
                  {label}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (isLast) submit();
            else goTo(step + 1);
          }}
          noValidate
        >
          {step === 0 && (
            <RecipientStep
              recipient={draft.recipient}
              onChange={(patch) => setDraft((d) => ({ ...d, recipient: { ...d.recipient, ...patch } }))}
              errors={errors}
              social={social}
            />
          )}
          {step === 1 && (
            <BudgetStep
              budget={draft.budget}
              onChange={(budget) => setDraft((d) => ({ ...d, budget }))}
              errors={errors}
            />
          )}
          {step === 2 && (
            <DeliveryStep
              shipTo={draft.shipTo}
              message={draft.message}
              surprise={draft.surprise}
              isSelf={draft.recipient.relationship === "myself"}
              onShipToChange={(patch) => setDraft((d) => ({ ...d, shipTo: { ...d.shipTo, ...patch } }))}
              onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
              errors={errors}
            />
          )}
          {step === 3 && (
            <PaymentStep
              mode={paymentMode}
              publishableKey={publishableKey}
              payment={draft.payment}
              budgetCents={budgetCents(draft) ?? 0}
              onChange={(payment) => setDraft((d) => ({ ...d, payment }))}
              errors={errors}
            />
          )}
          {step === 4 && <ReviewStep draft={draft} goTo={goTo} />}

          {submitError && (
            <p className="mt-6 rounded-xl bg-santa-red/10 p-3 text-sm text-santa-red" role="alert">
              {submitError}
            </p>
          )}

          <div className="mt-8 flex items-center justify-between">
            {step > 0 ? (
              <Button type="button" variant="ghost" onClick={() => goTo(step - 1)}>
                Back
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" disabled={submitting}>
              {isLast ? (
                <>
                  <GiftIcon className="h-4 w-4" />
                  {submitting ? "Sending Santa…" : "Send Santa shopping"}
                </>
              ) : (
                "Continue"
              )}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
