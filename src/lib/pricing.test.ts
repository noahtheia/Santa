import { describe, expect, it } from "vitest";
import { mockCatalog } from "./gifts/catalog";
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
    for (let budget = 100; budget <= 50_000; budget++) {
      const s = maxSubtotalWithinBudget(budget);
      expect(s + serviceFeeCents(s)).toBeLessThanOrEqual(budget);
      expect(s + 1 + serviceFeeCents(s + 1)).toBeGreaterThan(budget);
    }
  });
});

describe("catalog + pricing", () => {
  it("never offers a gift whose total with the fee exceeds the budget", async () => {
    for (const budget of [100, 500, 1000, 1995, 2000, 2500, 5000]) {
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
});
