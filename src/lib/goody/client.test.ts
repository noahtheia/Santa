import { describe, expect, it } from "vitest";
import { createGoodyClient, GoodyError } from "./client";
import { fakeFetch, product } from "./test-helpers";

const BASE = "https://api.sandbox.ongoody.com";

const cart = {
  price_product: 2400,
  price_shipping: 800,
  price_processing_fee: 160,
  price_pre_tax: 3360,
  price_est_tax_high: 336,
  price_est_total_high: 3696,
};

describe("Goody client", () => {
  it("sends the API key and skips products that don't match the schema", async () => {
    const { impl, calls } = fakeFetch({
      "GET /v1/products": () => ({
        json: { data: [product(), { id: "broken" }], list_meta: { total_count: 2 } },
      }),
    });
    const client = createGoodyClient({ apiKey: "key_123", baseUrl: BASE, fetchImpl: impl });
    const page = await client.listProducts(1);

    expect(page.products.map((p) => p.id)).toEqual(["prod_1"]);
    expect(page.skipped).toBe(1);
    expect(page.totalCount).toBe(2);
    expect(calls[0].headers.Authorization).toBe("Bearer key_123");
    expect(calls[0].url).toBe(`${BASE}/v1/products?page=1&per_page=100&country_code=US`);
  });

  it.each([
    ["cart_price / total_price", { cart_price: cart, total_price: { est_tax_calculated: 300, est_total_calculated: 3660 } }],
    [
      "cart_price_estimate / total_price_estimate",
      { cart_price_estimate: cart, total_price_estimate: { est_tax_calculated: 300, est_total_calculated: 3660 } },
    ],
  ])("reads a price response named %s", async (_name, json) => {
    const { impl } = fakeFetch({ "POST /v1/order_batches/price": () => ({ json }) });
    const client = createGoodyClient({ apiKey: "k", baseUrl: BASE, fetchImpl: impl });
    const price = await client.priceOrderBatch({ send_method: "direct_send", recipients: [], cart: { items: [] } });
    expect(price.cart.price_pre_tax).toBe(3360);
    expect(price.total?.est_total_calculated).toBe(3660);
  });

  it("rejects a price response without a cart price", async () => {
    const { impl } = fakeFetch({ "POST /v1/order_batches/price": () => ({ json: { total_price: {} } }) });
    const client = createGoodyClient({ apiKey: "k", baseUrl: BASE, fetchImpl: impl });
    await expect(
      client.priceOrderBatch({ send_method: "direct_send", recipients: [], cart: { items: [] } }),
    ).rejects.toThrow(/Unexpected response/);
  });

  it("turns error responses into GoodyErrors that say whether the outcome is unknown", async () => {
    const { impl } = fakeFetch({
      "POST /v1/order_batches": () => ({ status: 422, json: { error: "Product is out of stock" } }),
      "GET /v1/orders/o1": () => ({ status: 503, json: null }),
    });
    const client = createGoodyClient({ apiKey: "k", baseUrl: BASE, fetchImpl: impl });

    const rejected = await client
      .createOrderBatch({ from_name: "x", send_method: "direct_send", recipients: [], cart: { items: [] } })
      .catch((e) => e);
    expect(rejected).toBeInstanceOf(GoodyError);
    expect(rejected.message).toBe("Product is out of stock");
    expect(rejected.status).toBe(422);
    expect(rejected.uncertain).toBe(false);

    const unavailable = await client.getOrder("o1").catch((e) => e);
    expect(unavailable.status).toBe(503);
    expect(unavailable.uncertain).toBe(true);
  });

  it("treats a request that never got an answer as uncertain", async () => {
    const failing = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const client = createGoodyClient({ apiKey: "k", baseUrl: BASE, fetchImpl: failing });
    const err = await client.getOrder("o1").catch((e) => e);
    expect(err).toBeInstanceOf(GoodyError);
    expect(err.status).toBe(0);
    expect(err.uncertain).toBe(true);
  });

  it("looks up an order batch by our reference", async () => {
    const { impl, calls } = fakeFetch({
      "GET /v1/order_batches": () => ({
        json: { data: [{ id: "b1", send_status: "complete", orders_preview: [{ id: "o1", status: "created" }] }] },
      }),
    });
    const client = createGoodyClient({ apiKey: "k", baseUrl: BASE, fetchImpl: impl });
    const batch = await client.findOrderBatchByReference("santa-abc");
    expect(batch?.orders_preview?.[0].id).toBe("o1");
    expect(calls[0].url).toContain("customer_reference_id=santa-abc");
  });
});
