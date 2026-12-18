import { describe, expect, it } from "vitest";
import { mockCatalog } from "./gifts/catalog";
import { MAX_BUDGET_CENTS, MIN_BUDGET_CENTS } from "./schema";
import {
  maxSubtotalWithinBudget,
  priceFor,
  SERVICE_FEE_BPS,
  SERVICE_FEE_LABEL,
  serviceFeeCents,
} from "./pricing";

describe("service fee", () => {
  it("is 5%", () => {
    expect(SERVICE_FEE_BPS).toBe(500);
    expect(SERVICE_FEE_LABEL).toBe("5%");
  });

  it("rounds to the nearest cent", () => {
    expect(serviceFeeCents(0)).toBe(0);
    expect(serviceFeeCents(1900)).toBe(95);
    expect(serviceFeeCents(99)).toBe(5); // 4.95¢
    expect(serviceFeeCents(1650)).toBe(83); // 82.5¢ rounds up
    expect(serviceFeeCents(75)).toBe(4); // 3.75¢
  });

  it("is charged on item + shipping", () => {
    expect(priceFor({ priceCents: 1400, shippingCents: 500 })).toEqual({
      itemCents: 1400,
      shippingCents: 500,
      serviceFeeCents: 95,
      totalCents: 1995,
    });
  });
});

describe("maxSubtotalWithinBudget", () => {
  it("leaves room for the fee", () => {
    expect(maxSubtotalWithinBudget(100)).toBe(95);
    expect(maxSubtotalWithinBudget(2500)).toBe(2381);
  });

  it("is the largest subtotal that fits, for every allowed budget", () => {
    for (let budget = MIN_BUDGET_CENTS; budget <= MAX_BUDGET_CENTS; budget++) {
      const s = maxSubtotalWithinBudget(budget);
      expect(s + serviceFeeCents(s)).toBeLessThanOrEqual(budget);
      expect(s + 1 + serviceFeeCents(s + 1)).toBeGreaterThan(budget);
    }
  });
});

describe("catalog + pricing", () => {
  it("never offers a gift whose total with the fee exceeds the budget", async () => {
    for (const budget of [MIN_BUDGET_CENTS, 3000, 5000, 10_000, MAX_BUDGET_CENTS]) {
      const items = await mockCatalog.search({
        interests: [],
        avoid: "",
        maxSubtotalCents: maxSubtotalWithinBudget(budget),
        allowDigital: true,
        limit: 100,
      });
      for (const item of items) {
        expect(priceFor(item).totalCents).toBeLessThanOrEqual(budget);
      }
    }
  });

  it("always has physical gifts at the minimum budget, so no email is required", async () => {
    const items = await mockCatalog.search({
      interests: [],
      avoid: "",
      maxSubtotalCents: maxSubtotalWithinBudget(MIN_BUDGET_CENTS),
      allowDigital: false,
      limit: 100,
    });
    expect(items.length).toBeGreaterThanOrEqual(10);
  });

  it("has nothing so cheap it would waste a minimum budget", async () => {
    const items = await mockCatalog.search({
      interests: [],
      avoid: "",
      maxSubtotalCents: Infinity,
      allowDigital: true,
      limit: 1000,
    });
    for (const item of items) expect(priceFor(item).totalCents, item.id).toBeGreaterThanOrEqual(500);
  });
});
