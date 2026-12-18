"use client";

import { SERVICE_FEE_LABEL } from "@/lib/pricing";
import { MIN_BUDGET_CENTS } from "@/lib/schema";
import { cx, Field } from "../ui";
import type { Errors } from "./draft";

const QUICK_PICKS = ["25", "35", "50", "100"];

export function BudgetStep({
  budget,
  onChange,
  errors,
}: {
  budget: string;
  onChange: (budget: string) => void;
  errors: Errors;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-bold text-ink">What&apos;s the budget?</h2>
        <p className="mt-1 text-ink-muted">
          This covers the gift, shipping, and our {SERVICE_FEE_LABEL} service fee. You&apos;re charged
          for what Santa actually spends plus the fee, and never more than this.
        </p>
      </div>

      <Field
        label="Budget (USD)"
        htmlFor="budget"
        error={errors.budget}
        hint={`The minimum is $${MIN_BUDGET_CENTS / 100}.`}
      >
        <div className="relative max-w-48">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-lg text-ink-muted">
            $
          </span>
          <input
            id="budget"
            inputMode="decimal"
            value={budget}
            onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
            aria-invalid={!!errors.budget}
            className="w-full rounded-xl border border-ink/15 bg-white py-3 pl-8 pr-3.5 text-2xl font-semibold text-ink focus:border-pine focus:outline-none focus:ring-2 focus:ring-pine/20 aria-[invalid=true]:border-santa-red"
          />
        </div>
      </Field>

      <div className="flex flex-wrap gap-2">
        {QUICK_PICKS.map((amount) => (
          <button
            key={amount}
            type="button"
            onClick={() => onChange(amount)}
            aria-pressed={budget === amount}
            className={cx(
              "rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
              budget === amount
                ? "border-pine bg-pine text-white"
                : "border-ink/15 bg-white text-ink hover:border-pine/40",
            )}
          >
            ${amount}
          </button>
        ))}
      </div>
    </div>
  );
}
