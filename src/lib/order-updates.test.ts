import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FulfillmentProvider, OrderUpdate } from "./fulfillment";
import { santaRecord } from "./test-store";
import type { SantaRecord } from "./types";

const store = vi.hoisted(() => ({ current: undefined as unknown as ReturnType<typeof import("./test-store").memoryStore> }));
vi.mock("./store", async () => {
  const { memoryStore } = await import("./test-store");
  store.current = memoryStore();
  return store.current;
});

const refund = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("./payments", () => ({ refund }));

const fake = vi.hoisted(() => ({ provider: undefined as FulfillmentProvider | undefined }));
vi.mock("./providers", () => ({ fulfillmentByName: () => fake.provider }));

const { applyOrderUpdate, refreshFulfillment } = await import("./order-updates");

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

async function ordered(overrides: Partial<SantaRecord> = {}) {
  return store.current.createSanta(
    santaRecord({
      status: "ordered",
      orderId: "order_1",
      chargeId: "ch_1",
      fulfillment: { provider: "goody", state: "processing", checkedAt: minutesAgo(10) },
      ...overrides,
    }),
  );
}

function provider(getOrder: () => Promise<OrderUpdate>): FulfillmentProvider {
  return {
    name: "goody",
    live: false,
    quote: vi.fn(),
    placeOrder: vi.fn(),
    getOrder: vi.fn(getOrder),
  };
}

beforeEach(() => {
  store.current.records.clear();
  refund.mockClear();
  fake.provider = undefined;
});

describe("applyOrderUpdate", () => {
  it("records shipping progress and never moves it backwards", async () => {
    await ordered();
    await applyOrderUpdate("s1", { state: "shipped", carrier: "UPS", eta: "2026-12-23" });
    const after = await applyOrderUpdate("s1", { state: "processing" });
    expect(after?.fulfillment).toMatchObject({ state: "shipped", carrier: "UPS", eta: "2026-12-23" });

    const delivered = await applyOrderUpdate("s1", { state: "delivered" });
    expect(delivered?.fulfillment?.state).toBe("delivered");
    expect(delivered?.status).toBe("ordered");
  });

  it("refunds a canceled order exactly once", async () => {
    await ordered();
    await Promise.all([
      applyOrderUpdate("s1", { state: "canceled" }),
      applyOrderUpdate("s1", { state: "canceled" }),
    ]);
    await applyOrderUpdate("s1", { state: "refunded" });

    const santa = await store.current.getSanta("s1");
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund).toHaveBeenCalledWith("ch_1");
    expect(santa?.status).toBe("failed");
    expect(santa?.error).toBe("The store canceled this order before it shipped. Your card has been refunded.");
  });

  it("says so when the refund fails", async () => {
    refund.mockRejectedValueOnce(new Error("stripe down"));
    await ordered();
    const santa = await applyOrderUpdate("s1", { state: "refunded" });
    expect(santa?.error).toMatch(/couldn't refund your card automatically/);
  });

  it("ignores updates for santas that aren't ordered", async () => {
    await store.current.createSanta(santaRecord({ status: "failed" }));
    await applyOrderUpdate("s1", { state: "canceled" });
    expect(refund).not.toHaveBeenCalled();
  });
});

describe("refreshFulfillment", () => {
  it("asks the partner about an order on its way", async () => {
    fake.provider = provider(async () => ({ state: "shipped", carrier: "USPS" }));
    const santa = await refreshFulfillment(await ordered());
    expect(santa.fulfillment).toMatchObject({ state: "shipped", carrier: "USPS" });
  });

  it("doesn't ask again within a minute, or after delivery", async () => {
    fake.provider = provider(async () => ({ state: "shipped" }));
    await refreshFulfillment(await ordered({ fulfillment: { provider: "goody", state: "processing", checkedAt: minutesAgo(0.5) } }));
    store.current.records.clear();
    await refreshFulfillment(await ordered({ fulfillment: { provider: "goody", state: "delivered", checkedAt: minutesAgo(60) } }));
    expect(fake.provider.getOrder).not.toHaveBeenCalled();
  });

  it("returns the stored record when the partner can't be reached", async () => {
    fake.provider = provider(async () => {
      throw new Error("network down");
    });
    const santa = await ordered();
    expect(await refreshFulfillment(santa)).toBe(santa);
  });
});
