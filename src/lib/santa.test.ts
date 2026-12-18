import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FulfillmentProvider } from "./fulfillment";
import type { CostQuote } from "./pricing";
import { santaRecord } from "./test-store";
import type { GiftItem, GiftPick } from "./types";

const store = vi.hoisted(() => ({ current: undefined as unknown as ReturnType<typeof import("./test-store").memoryStore> }));
vi.mock("./store", async () => {
  const { memoryStore } = await import("./test-store");
  store.current = memoryStore();
  return store.current;
});

const payments = vi.hoisted(() => ({
  mode: "stripe" as "stripe" | "mock",
  live: false,
  charge: vi.fn(async () => ({ chargeId: "ch_1" })),
  refund: vi.fn(async () => {}),
}));
vi.mock("./payments", () => ({
  PaymentError: class PaymentError extends Error {},
  paymentMode: () => payments.mode,
  paymentsLive: () => payments.live,
  charge: payments.charge,
  refund: payments.refund,
}));

const fake = vi.hoisted(() => ({
  provider: undefined as unknown as FulfillmentProvider,
  picks: [] as string[],
}));
vi.mock("./providers", () => ({ getFulfillment: () => fake.provider }));

vi.mock("./gifts/picker", () => ({
  NoGiftFitsError: class NoGiftFitsError extends Error {},
  pickGift: vi.fn(async ({ excludeIds }: { excludeIds: string[] }) => {
    const id = fake.picks.find((p) => !excludeIds.includes(p));
    if (!id) throw new Error("no candidates");
    const item: GiftItem = {
      id,
      title: id,
      description: "",
      priceCents: 2000,
      shippingCents: 500,
      kind: "physical",
      tags: [],
    };
    return { item, reason: "fits", giftNote: "Happy holidays", pickedBy: "heuristic" } satisfies GiftPick;
  }),
}));

const { runSecretSanta } = await import("./santa");

const quote = (totalCents: number): CostQuote => ({
  itemCents: totalCents - 700,
  shippingCents: 500,
  handlingCents: 100,
  taxCents: 100,
  totalCents,
});

function makeProvider(overrides: Partial<FulfillmentProvider> = {}): FulfillmentProvider {
  return {
    name: "goody",
    live: false,
    quote: vi.fn(async ({ item }) => quote(item.id === "pricey" ? 6000 : 3000)),
    placeOrder: vi.fn(async () => ({ orderId: "order_1" })),
    ...overrides,
  };
}

beforeEach(() => {
  store.current.records.clear();
  payments.mode = "stripe";
  payments.live = false;
  payments.charge.mockClear();
  payments.refund.mockClear();
  fake.provider = makeProvider();
  fake.picks = ["cocoa"];
});

async function run(overrides = {}) {
  await store.current.createSanta(santaRecord(overrides));
  await runSecretSanta("s1");
  return (await store.current.getSanta("s1"))!;
}

describe("runSecretSanta", () => {
  it("charges the quoted total plus the fee, then places the order", async () => {
    const santa = await run();
    expect(santa.status).toBe("ordered");
    expect(santa.orderId).toBe("order_1");
    expect(santa.fulfillment).toMatchObject({ provider: "goody", state: "processing" });
    // 3000 quoted + 5% fee
    expect(santa.price).toMatchObject({ totalCents: 3150, serviceFeeCents: 150, taxCents: 100, handlingCents: 100 });
    expect(payments.charge).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 3150, idempotencyKey: "santa-s1-charge" }),
    );
    expect(fake.provider.placeOrder).toHaveBeenCalledWith(
      expect.objectContaining({ reference: "s1", notifyRecipient: true, giftNote: "Happy holidays" }),
    );
  });

  it("picks again when the live quote comes in over budget", async () => {
    fake.picks = ["pricey", "cocoa"];
    const santa = await run();
    expect(santa.status).toBe("ordered");
    expect(santa.pick?.item.id).toBe("cocoa");
    expect(fake.provider.quote).toHaveBeenCalledTimes(2);
  });

  it("gives up without charging when nothing fits after three quotes", async () => {
    fake.provider = makeProvider({ quote: vi.fn(async () => quote(6000)) });
    fake.picks = ["a", "b", "c", "d"];
    const santa = await run();
    expect(santa.status).toBe("failed");
    expect(santa.error).toMatch(/couldn't find a gift that fits this budget/);
    expect(fake.provider.quote).toHaveBeenCalledTimes(3);
    expect(payments.charge).not.toHaveBeenCalled();
  });

  it("refunds the card when the order can't be placed", async () => {
    fake.provider = makeProvider({
      placeOrder: vi.fn(async () => {
        throw new Error("out of stock");
      }),
    });
    const santa = await run();
    expect(santa.status).toBe("failed");
    expect(payments.refund).toHaveBeenCalledWith("ch_1");
    expect(santa.error).toMatch(/Your card has been refunded/);
  });

  it("never places a real order without taking real payment", async () => {
    payments.mode = "mock";
    fake.provider = makeProvider({ live: true });
    const santa = await run({ payment: { mode: "mock" } });
    expect(santa.status).toBe("failed");
    expect(fake.provider.quote).not.toHaveBeenCalled();
    expect(fake.provider.placeOrder).not.toHaveBeenCalled();
  });

  it("never takes real money for a test order", async () => {
    payments.live = true;
    const santa = await run();
    expect(santa.status).toBe("failed");
    expect(santa.error).toMatch(/wasn't charged/);
    expect(payments.charge).not.toHaveBeenCalled();
  });

  it("keeps order emails away from someone buying a surprise for themselves", async () => {
    await run({ surprise: true, recipient: { ...santaRecord().recipient, relationship: "myself" } });
    expect(fake.provider.placeOrder).toHaveBeenCalledWith(expect.objectContaining({ notifyRecipient: false }));
  });

  it("only runs a pending santa once", async () => {
    await run();
    await runSecretSanta("s1");
    expect(payments.charge).toHaveBeenCalledTimes(1);
  });
});
