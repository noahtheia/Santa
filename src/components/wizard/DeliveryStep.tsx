"use client";

import { Field, TextArea, TextInput } from "../ui";
import type { Errors, ShipToDraft } from "./draft";

export function DeliveryStep({
  shipTo,
  message,
  surprise,
  isSelf,
  onShipToChange,
  onChange,
  errors,
}: {
  shipTo: ShipToDraft;
  message: string;
  surprise: boolean;
  isSelf: boolean;
  onShipToChange: (patch: Partial<ShipToDraft>) => void;
  onChange: (patch: { message?: string; surprise?: boolean }) => void;
  errors: Errors;
}) {
  const field = (key: keyof ShipToDraft) => ({
    id: `ship-${key}`,
    value: shipTo[key],
    onChange: (e: { target: { value: string } }) => onShipToChange({ [key]: e.target.value }),
    "aria-invalid": !!errors[`shipTo.${key}`],
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-bold text-ink">Where should Santa send it?</h2>
        <p className="mt-1 text-ink-muted">US addresses only for now.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-6">
        <div className="sm:col-span-6">
          <Field label="Recipient's full name" htmlFor="ship-name" error={errors["shipTo.name"]}>
            <TextInput {...field("name")} autoComplete="shipping name" />
          </Field>
        </div>
        <div className="sm:col-span-6">
          <Field label="Street address" htmlFor="ship-line1" error={errors["shipTo.line1"]}>
            <TextInput {...field("line1")} autoComplete="shipping address-line1" />
          </Field>
        </div>
        <div className="sm:col-span-6">
          <Field label="Apartment, suite, etc. (optional)" htmlFor="ship-line2" error={errors["shipTo.line2"]}>
            <TextInput {...field("line2")} autoComplete="shipping address-line2" />
          </Field>
        </div>
        <div className="sm:col-span-3">
          <Field label="City" htmlFor="ship-city" error={errors["shipTo.city"]}>
            <TextInput {...field("city")} autoComplete="shipping address-level2" />
          </Field>
        </div>
        <div className="sm:col-span-1">
          <Field label="State" htmlFor="ship-state" error={errors["shipTo.state"]}>
            <TextInput {...field("state")} maxLength={2} placeholder="CA" autoComplete="shipping address-level1" />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="ZIP" htmlFor="ship-postalCode" error={errors["shipTo.postalCode"]}>
            <TextInput {...field("postalCode")} inputMode="numeric" autoComplete="shipping postal-code" />
          </Field>
        </div>
        <div className="sm:col-span-6">
          <Field
            label="Recipient's email (optional)"
            htmlFor="ship-email"
            error={errors["shipTo.email"]}
            hint="Needed for digital gifts. Otherwise we only use it for delivery updates, never marketing."
          >
            <TextInput {...field("email")} type="email" autoComplete="off" />
          </Field>
        </div>
      </div>

      <Field
        label="Add a note (optional)"
        htmlFor="message"
        hint="Santa will sign it “Your Secret Santa.” Your name is never shared."
      >
        <TextArea
          id="message"
          value={message}
          maxLength={300}
          onChange={(e) => onChange({ message: e.target.value })}
          placeholder="Happy holidays! Thanks for being awesome this year."
        />
      </Field>

      <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-ink/10 bg-white p-4">
        <input
          type="checkbox"
          checked={surprise}
          onChange={(e) => onChange({ surprise: e.target.checked })}
          className="mt-1 h-4 w-4 accent-santa-red"
        />
        <span>
          <span className="block font-medium text-ink">Keep it a surprise from me too</span>
          <span className="block text-sm text-ink-muted">
            {isSelf
              ? "Perfect for a gift to yourself: we won't show what Santa picked until it arrives."
              : "We won't show you what Santa picked. You'll just see that it's on the way."}
          </span>
        </span>
      </label>
    </div>
  );
}
