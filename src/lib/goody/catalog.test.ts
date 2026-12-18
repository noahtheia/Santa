import { describe, expect, it } from "vitest";
import { rankItems } from "../gifts/catalog";
import type { GiftItem } from "../types";
import { estimatedCostCents, loadGoodyCatalog, toGiftItem } from "./catalog";
import { createGoodyClient } from "./client";
import { fakeFetch, product } from "./test-helpers";

describe("toGiftItem", () => {
  it("maps a fixed-price product to a gift with brand shipping and searchable tags", () => {
    const item = toGiftItem(product())!;
    expect(item).toMatchObject({
      id: "prod_1",
      title: "Hot Cocoa Trio from Cocoa Co",
      description: "Three rich cocoa blends",
      priceCents: 2400,
      shippingCents: 800,
      kind: "physical",
      restrictedStates: [],
    });
    expect(item.variants).toBeUndefined();
    expect(item.tags).toEqual(expect.arrayContaining(["food & drink", "food", "drink", "sweets", "cocoa", "blends"]));
  });

  it("ships free once the brand's free-shipping minimum is met", () => {
    expect(toGiftItem(product({ price: 5000 }))!.shippingCents).toBe(0);
    expect(toGiftItem(product({ price: 4999 }))!.shippingCents).toBe(800);
  });

  it("skips gift cards, inactive products and multi-part choices", () => {
    expect(toGiftItem(product({ price_is_variable: true }))).toBeNull();
    expect(toGiftItem(product({ price: 0 }))).toBeNull();
    expect(toGiftItem(product({ status: "inactive" }))).toBeNull();
    expect(toGiftItem(product({ variant_groups: [{ id: "g", name: "Pick a box" }] }))).toBeNull();
  });

  it("skips anything that needs a size", () => {
    const sized = { variants_num_selectable: 1, variants: [{ id: "v", name: "M" }] };
    expect(toGiftItem(product({ ...sized, variants_label: "Size" }))).toBeNull();
    expect(toGiftItem(product({ ...sized, variants_label: "Choose your fit" }))).toBeNull();
    expect(toGiftItem(product({ variants_num_selectable: 1, variants: [] }))).toBeNull();
  });

  it("picks the first flavors when the product needs some", () => {
    const flavors = [
      { id: "a", name: "Peppermint" },
      { id: "b", name: "Salted Caramel" },
    ];
    expect(toGiftItem(product({ variants_label: "Flavor", variants_num_selectable: 1, variants: flavors }))!.variants).toEqual([
      "Peppermint",
    ]);
    expect(toGiftItem(product({ variants_label: "Flavor", variants_num_selectable: 3, variants: flavors }))!.variants).toEqual([
      "Peppermint",
      "Salted Caramel",
      "Peppermint",
    ]);
  });

  it("keeps the states a product can't ship to", () => {
    expect(toGiftItem(product({ restricted_states: ["ca", "UT"] }))!.restrictedStates).toEqual(["CA", "UT"]);
  });
});

describe("loadGoodyCatalog", () => {
  it("pages through the catalog until a short page", async () => {
    const pages = [
      Array.from({ length: 100 }, (_, i) => product({ id: `p${i}` })),
      [product({ id: "last" }), product({ id: "card", price_is_variable: true })],
    ];
    const { impl, calls } = fakeFetch({
      "GET /v1/products": () => ({ json: { data: pages[calls.length - 1] ?? [] } }),
    });
    const items = await loadGoodyCatalog(createGoodyClient({ apiKey: "k", baseUrl: "https://x.test", fetchImpl: impl }));
    expect(calls).toHaveLength(2);
    expect(items).toHaveLength(101);
    expect(items.at(-1)!.id).toBe("last");
  });
});

describe("rankItems with Goody estimates", () => {
  const item = (id: string, priceCents: number, extra: Partial<GiftItem> = {}): GiftItem => ({
    id,
    title: id,
    description: "",
    priceCents,
    shippingCents: 0,
    kind: "physical",
    tags: ["cocoa"],
    ...extra,
  });
  const search = { interests: ["cocoa"], avoid: "", allowDigital: false, limit: 10 };

  it("leaves headroom for tax and fees when filtering by budget", () => {
    // 2000 * 1.16 = 2320
    const items = [item("fits", 2000), item("too-close", 2100)];
    expect(rankItems(items, { ...search, maxCostCents: 2320 }, estimatedCostCents).map((i) => i.id)).toEqual(["fits"]);
  });

  it("drops excluded items and items that can't ship to the recipient's state", () => {
    const items = [item("a", 1000), item("b", 1000, { restrictedStates: ["CA"] }), item("c", 1000)];
    const ids = (opts: object) =>
      rankItems(items, { ...search, maxCostCents: 5000, ...opts }, estimatedCostCents).map((i) => i.id);
    expect(ids({ shipState: "ca" })).toEqual(["a", "c"]);
    expect(ids({ shipState: "NY", excludeIds: ["a"] })).toEqual(["b", "c"]);
  });
});
