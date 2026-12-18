import type { z } from "zod";
import {
  MAX_BUDGET_CENTS,
  MAX_BUDGET_MESSAGE,
  MIN_BUDGET_CENTS,
  MIN_BUDGET_MESSAGE,
  RecipientProfileSchema,
  ShippingAddressSchema,
  type CreateSantaInput,
  type PaymentInput,
} from "@/lib/schema";

export type RecipientDraft = Required<z.input<typeof RecipientProfileSchema>>;
export type ShipToDraft = Required<z.input<typeof ShippingAddressSchema>>;

export interface Draft {
  recipient: RecipientDraft;
  budget: string; // dollars, as typed
  shipTo: ShipToDraft;
  message: string;
  surprise: boolean;
  payment: PaymentInput | null;
}

/** Field errors keyed like "recipient.name" or "budget". */
export type Errors = Record<string, string | undefined>;

export const STEPS = ["Recipient", "Budget", "Delivery", "Payment", "Review"] as const;

export function emptyDraft(payment: PaymentInput | null): Draft {
  return {
    recipient: { name: "", relationship: "friend", interests: [], about: "", avoid: "" },
    budget: String(MIN_BUDGET_CENTS / 100),
    shipTo: {
      name: "",
      line1: "",
      line2: "",
      city: "",
      state: "",
      postalCode: "",
      country: "US",
      email: "",
    },
    message: "",
    surprise: false,
    payment,
  };
}

export function budgetCents(draft: Draft): number | null {
  if (draft.budget.trim() === "") return null;
  const dollars = Number(draft.budget);
  return Number.isFinite(dollars) ? Math.round(dollars * 100) : null;
}

function fieldErrors(result: z.ZodSafeParseResult<unknown>, prefix: string): Errors {
  if (result.success) return {};
  const errors: Errors = {};
  for (const issue of result.error.issues) {
    const key = `${prefix}.${String(issue.path[0])}`;
    errors[key] ??= issue.message;
  }
  return errors;
}

export function validateStep(step: number, draft: Draft): Errors {
  switch (STEPS[step]) {
    case "Recipient":
      return fieldErrors(RecipientProfileSchema.safeParse(draft.recipient), "recipient");
    case "Budget": {
      const cents = budgetCents(draft);
      if (cents === null) return { budget: "Enter a budget in dollars" };
      if (cents < MIN_BUDGET_CENTS) return { budget: MIN_BUDGET_MESSAGE };
      if (cents > MAX_BUDGET_CENTS) return { budget: MAX_BUDGET_MESSAGE };
      return {};
    }
    case "Delivery":
      return fieldErrors(ShippingAddressSchema.safeParse(draft.shipTo), "shipTo");
    case "Payment":
      return draft.payment ? {} : { payment: "Save a card to continue" };
    default:
      return {};
  }
}

export function toRequest(draft: Draft): Omit<CreateSantaInput, "payment"> & {
  payment: PaymentInput | null;
} {
  return {
    recipient: draft.recipient,
    budgetCents: budgetCents(draft) ?? 0,
    shipTo: draft.shipTo,
    message: draft.message,
    surprise: draft.surprise,
    payment: draft.payment,
  };
}
