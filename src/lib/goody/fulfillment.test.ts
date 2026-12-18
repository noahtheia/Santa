import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShippingAddress } from "../schema";
import type { GiftItem } from "../types";
import { createGoodyClient } from "./client";
import { createGoodyFulfillment, FROM_NAME, orderUpdateFrom, recipientFor } from "./fulfillment";
import { fakeFetch } from "./test-helpers";

const shipTo: ShippingAddress = {
  name: "Ada  King Lovelace",
  line1: "12 Elm St",
  line2: "",
  city: "Austin",
  state: "TX",
  postalCode: "78701",
  country: "US",
  email: "ada@example.com",
};

const item: GiftItem = {
  id: "prod_1",
  title: "Hot Cocoa Trio from Cocoa Co",
  description: "",
  priceCents: 2400,
  shippingCents: 800,
  kind: "physical",
  tags: [],
  variants: ["Peppermint"],
};

const cart = {
  price_product: 2400,
  price_shipping: 800,
  price_processing_fee: 160,
  price_pre_tax: 3360,
  price_est_tax_high: 336,
  price_est_total_high: 3696,
};

const batch = (orderId = "order_1") => ({
  id: "batch_1",
  send_status: "complete",
  customer_reference_id: "santa-s1",
  orders_preview: [{ id: orderId, status: "created" }],
});

function provider(routes: Parameters<typeof fakeFetch>[0]) {
  const fake = fakeFetch(routes);
  const client = createGoodyClient({ apiKey: "k", baseUrl: "https://api.sandbox.ongoody.com", fetchImpl: fake.impl });
  return { fulfillment: createGoodyFulfillment(() => client), calls: fake.calls };
}

beforeEach(() => vi.stubEnv("GOODY_CARD_ID", "card_holiday"));
afterEach(() => vi.unstubAllEnvs());

describe("recipientFor", () => {
  it("builds a Direct Send recipient with the mailing address", () => {
    expect(recipientFor(shipTo, true)).toEqual({
      first_name: "Ada",
      last_name: "King Lovelace",
      email: "ada@example.com",
      mailing_address: {
        first_name: "Ada",
        last_name: "King Lovelace",
        address_1: "12 Elm St",
        address_2: null,
        city: "Austin",
        state: "TX",
        postal_code: "78701",
        country: "US",
      },
    });
    expect(recipientFor(shipTo, false).email).toBeUndefined();
  });
});

describe("goody quote", () => {
  it("uses the tax Goody calculated for the address", async () => {
    const { fulfillment, calls } = provider({
      "POST /v1/order_batches/price": () => ({
        json: { cart_price: cart, total_price: { est_tax_calculated: 277, est_total_calculated: 3637 } },
      }),
    });
    expect(await fulfillment.quote({ item, shipTo })).toEqual({
      itemCents: 2400,
      shippingCents: 800,
      handlingCents: 160,
      taxCents: 277,
      totalCents: 3637,
    });
    expect(calls[0].body).toMatchObject({
      send_method: "direct_send",
      cart: { items: [{ product_id: "prod_1", quantity: 1, variants: ["Peppermint"] }] },
    });
    // Quotes never send the recipient's email.
    expect((calls[0].body as { recipients: { email?: string }[] }).recipients[0].email).toBeUndefined();
  });

  it("falls back to Goody's high tax estimate", async () => {
    const { fulfillment } = provider({ "POST /v1/order_batches/price": () => ({ json: { cart_price: cart } }) });
    const quote = await fulfillment.quote({ item, shipTo });
    expect(quote.taxCents).toBe(336);
    expect(quote.totalCents).toBe(3696);
  });

  it("never quotes less than the parts add up to", async () => {
    const { fulfillment } = provider({
      "POST /v1/order_batches/price": () => ({
        json: { cart_price: cart, total_price: { est_tax_calculated: 300, est_total_calculated: 3000 } },
      }),
    });
    expect((await fulfillment.quote({ item, shipTo })).totalCents).toBe(3660);
  });
});

describe("goody placeOrder", () => {
  const order = { reference: "s1", item, shipTo, giftNote: "Happy holidays!", notifyRecipient: true };

  it("sends a Direct Send batch paid from stored value, with our reference and note", async () => {
    const { fulfillment, calls } = provider({ "POST /v1/order_batches": () => ({ json: batch() }) });
    expect(await fulfillment.placeOrder(order)).toEqual({ orderId: "order_1" });
    expect(calls[0].body).toMatchObject({
      from_name: FROM_NAME,
      send_method: "direct_send",
      payment_method_id: "COMMERCE_STORED_VALUE",
      customer_reference_id: "santa-s1",
      notifications_enabled: true,
      card_id: "card_holiday",
      message: "Happy holidays!",
      recipients: [{ email: "ada@example.com", mailing_address: { address_1: "12 Elm St" } }],
    });
  });

  it("keeps the recipient's email out when they shouldn't be notified", async () => {
    const { fulfillment, calls } = provider({ "POST /v1/order_batches": () => ({ json: batch() }) });
    await fulfillment.placeOrder({ ...order, notifyRecipient: false });
    const body = calls[0].body as { notifications_enabled: boolean; recipients: { email?: string }[] };
    expect(body.notifications_enabled).toBe(false);
    expect(body.recipients[0].email).toBeUndefined();
  });

  it("recovers the order by reference when the create timed out on Goody's side", async () => {
    const { fulfillment, calls } = provider({
      "POST /v1/order_batches": () => ({ status: 504, json: null }),
      "GET /v1/order_batches": () => ({ json: { data: [batch("order_recovered")] } }),
    });
    expect(await fulfillment.placeOrder(order)).toEqual({ orderId: "order_recovered" });
    expect(calls.map((c) => c.method)).toEqual(["POST", "GET"]);
  });

  it("recovers when Goody says the reference was already used", async () => {
    const { fulfillment } = provider({
      "POST /v1/order_batches": () => ({ status: 422, json: { error: "customer_reference_id has already been taken" } }),
      "GET /v1/order_batches": () => ({ json: { data: [batch("order_first")] } }),
    });
    expect(await fulfillment.placeOrder(order)).toEqual({ orderId: "order_first" });
  });

  it("rethrows when the timed-out order never got created", async () => {
    const { fulfillment } = provider({
      "POST /v1/order_batches": () => ({ status: 502, json: null }),
      "GET /v1/order_batches": () => ({ json: { data: [] } }),
    });
    await expect(fulfillment.placeOrder(order)).rejects.toMatchObject({ status: 502 });
  });

  it("doesn't look anything up after a plain rejection", async () => {
    const { fulfillment, calls } = provider({
      "POST /v1/order_batches": () => ({ status: 422, json: { error: "Product is out of stock" } }),
    });
    await expect(fulfillment.placeOrder(order)).rejects.toThrow("Product is out of stock");
    expect(calls).toHaveLength(1);
  });

  it("picks a holiday greeting card when none is configured", async () => {
    vi.stubEnv("GOODY_CARD_ID", "");
    vi.resetModules();
    const { createGoodyFulfillment: fresh } = await import("./fulfillment");
    const fake = fakeFetch({
      "GET /v1/cards": () => ({
        json: { data: [{ id: "card_bday", occasions: ["Birthday"] }, { id: "card_xmas", occasions: ["Holidays"] }] },
      }),
      "POST /v1/order_batches": () => ({ json: batch() }),
    });
    const client = createGoodyClient({ apiKey: "k", baseUrl: "https://x.test", fetchImpl: fake.impl });
    await fresh(() => client).placeOrder(order);
    expect(fake.calls[1].body).toMatchObject({ card_id: "card_xmas", message: "Happy holidays!" });
  });
});

describe("orderUpdateFrom", () => {
  it("maps Goody statuses and events to shipping progress", () => {
    const shipment = { tracking_carrier: "UPS", delivery_eta: "2026-12-23" };
    expect(orderUpdateFrom({ id: "o", status: "paid" })).toEqual({ state: "processing" });
    expect(orderUpdateFrom({ id: "o", status: "shipped", shipments: [shipment] })).toEqual({
      state: "shipped",
      carrier: "UPS",
      eta: "2026-12-23",
    });
    expect(orderUpdateFrom({ id: "o", status: "delivered" }).state).toBe("delivered");
    expect(orderUpdateFrom({ id: "o", status: "failed" }).state).toBe("canceled");
    expect(orderUpdateFrom({ id: "o", status: "delivered" }, "order.refunded").state).toBe("refunded");
    expect(orderUpdateFrom({ id: "o", status: "paid" }, "order.canceled").state).toBe("canceled");
  });
});
