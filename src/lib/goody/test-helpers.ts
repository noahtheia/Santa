import type { GoodyProduct } from "./client";

/** A fetch stand-in that answers from a route table and records every call. */
export function fakeFetch(routes: Record<string, (body: unknown) => { status?: number; json: unknown }>) {
  const calls: { method: string; url: string; headers: Record<string, string>; body: unknown }[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, headers: init?.headers as Record<string, string>, body });
    const path = new URL(url).pathname;
    const route = routes[`${method} ${path}`];
    if (!route) return new Response(JSON.stringify({ error: `no route for ${method} ${path}` }), { status: 404 });
    const { status = 200, json } = route(body);
    return new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { impl, calls };
}

export function product(overrides: Partial<GoodyProduct> = {}): GoodyProduct {
  return {
    id: "prod_1",
    name: "Hot Cocoa Trio",
    brand: { id: "brand_1", name: "Cocoa Co", shipping_price: 800, free_shipping_minimum: 5000, brand_values: [] },
    subtitle: "Three rich cocoa blends",
    subtitle_short: "Three rich cocoa blends",
    variants_label: null,
    variants_num_selectable: 0,
    variants: [],
    variant_groups: [],
    price: 2400,
    price_is_variable: false,
    categories: [{ name: "Food & Drink", subcategories: [{ name: "Sweets" }] }],
    restricted_states: [],
    status: "active",
    ...overrides,
  };
}
