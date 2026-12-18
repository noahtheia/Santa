import { z } from "zod";

/**
 * Shared validation schemas. Used by the wizard (client) and the API (server),
 * so the server never trusts the browser but both agree on the shape.
 */

/** $25. Below this, card processing costs eat most of the service fee. */
export const MIN_BUDGET_CENTS = 2_500;
export const MAX_BUDGET_CENTS = 50_000; // $500
export const MIN_BUDGET_MESSAGE = `The minimum budget is $${MIN_BUDGET_CENTS / 100}`;
export const MAX_BUDGET_MESSAGE = `The maximum budget is $${MAX_BUDGET_CENTS / 100}`;

export const RELATIONSHIPS = [
  "myself",
  "friend",
  "family",
  "partner",
  "coworker",
  "other",
] as const;

export const RecipientProfileSchema = z.object({
  name: z.string().trim().min(1, "Who is this for?").max(80),
  relationship: z.enum(RELATIONSHIPS),
  interests: z
    .array(z.string().trim().min(1).max(40))
    .min(1, "Add at least one interest")
    .max(15),
  about: z.string().trim().max(1000).default(""),
  avoid: z.string().trim().max(500).default(""),
});
export type RecipientProfile = z.infer<typeof RecipientProfileSchema>;

export const ShippingAddressSchema = z.object({
  name: z.string().trim().min(1, "Recipient name is required").max(100),
  line1: z.string().trim().min(1, "Street address is required").max(200),
  line2: z.string().trim().max(200).default(""),
  city: z.string().trim().min(1, "City is required").max(100),
  state: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "Use the 2-letter state code")
    .transform((s) => s.toUpperCase()),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{5}(-\d{4})?$/, "Use a 5-digit ZIP code"),
  country: z.literal("US"),
  /** Optional, but digital gifts (the only ones that fit tiny budgets) need it. */
  email: z.union([z.literal(""), z.email("Enter a valid email")]).default(""),
});
export type ShippingAddress = z.infer<typeof ShippingAddressSchema>;

export const PaymentInputSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("mock") }),
  z.object({
    mode: z.literal("stripe"),
    customerId: z.string().startsWith("cus_"),
    setupIntentId: z.string().startsWith("seti_"),
  }),
]);
export type PaymentInput = z.infer<typeof PaymentInputSchema>;

export const CreateSantaSchema = z.object({
  recipient: RecipientProfileSchema,
  budgetCents: z
    .number()
    .int()
    .min(MIN_BUDGET_CENTS, MIN_BUDGET_MESSAGE)
    .max(MAX_BUDGET_CENTS, MAX_BUDGET_MESSAGE),
  shipTo: ShippingAddressSchema,
  message: z.string().trim().max(300).default(""),
  /** Hide the gift from the person who set this up until it arrives. */
  surprise: z.boolean().default(false),
  payment: PaymentInputSchema,
});
export type CreateSantaInput = z.infer<typeof CreateSantaSchema>;
