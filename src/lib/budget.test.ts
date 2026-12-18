import { describe, expect, it } from "vitest";
import { emptyDraft, validateStep } from "@/components/wizard/draft";
import { CreateSantaSchema, MAX_BUDGET_CENTS, MIN_BUDGET_CENTS } from "./schema";

describe("budget limits", () => {
  it("are $25 to $500", () => {
    expect(MIN_BUDGET_CENTS).toBe(2500);
    expect(MAX_BUDGET_CENTS).toBe(50_000);
  });

  it("are enforced by the server schema", () => {
    const budget = CreateSantaSchema.shape.budgetCents;
    expect(budget.safeParse(2499).error?.issues[0].message).toBe("The minimum budget is $25");
    expect(budget.safeParse(2500).success).toBe(true);
    expect(budget.safeParse(50_000).success).toBe(true);
    expect(budget.safeParse(50_001).error?.issues[0].message).toBe("The maximum budget is $500");
  });

  it("are enforced by the wizard, which starts at the minimum", () => {
    const draft = emptyDraft({ mode: "mock" });
    expect(draft.budget).toBe("25");
    const budgetStep = 1;
    expect(validateStep(budgetStep, draft)).toEqual({});
    expect(validateStep(budgetStep, { ...draft, budget: "24.99" })).toEqual({
      budget: "The minimum budget is $25",
    });
    expect(validateStep(budgetStep, { ...draft, budget: "1" }).budget).toBe("The minimum budget is $25");
    expect(validateStep(budgetStep, { ...draft, budget: "500.01" }).budget).toBe("The maximum budget is $500");
  });
});
