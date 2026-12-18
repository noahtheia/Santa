import { rankItems, subtotalCents, type GiftCatalog } from "../gifts/catalog";
import type { GiftItem } from "../types";
import { getGoodyClient, type GoodyClient, type GoodyProduct } from "./client";

/**
 * Goody's catalog as Secret Santa gift candidates.
 *
 * Goody's price for an order is product + brand shipping + a processing fee +
 * sales tax. The catalog only knows the first two, so candidates are filtered
 * with a conservative estimate, and the exact cost comes from a live quote
 * before anything is charged (see goodyFulfillment.quote).
 */

/** Product + shipping, plus headroom for the processing fee (~5%) and sales tax (Goody estimates up to 10%). */
export const ESTIMATE_MARKUP = 1.16;
export const estimatedCostCents = (item: GiftItem) => Math.ceil(subtotalCents(item) * ESTIMATE_MARKUP);

const CACHE_TTL_MS = 60 * 60 * 1000;
const PER_PAGE = 100;
const MAX_PAGES = 50;

const words = (s: string | null | undefined) =>
  (s ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);

/**
 * Turn a Goody product into a gift item, or null if Santa can't send it blind:
 * variable-priced items (gift cards), and anything that needs a size or a
 * multi-part choice the recipient would normally make.
 */
export function toGiftItem(p: GoodyProduct): GiftItem | null {
  if (p.price_is_variable || p.price <= 0) return null;
  if (p.status && p.status !== "active") return null;
  if (p.variant_groups && p.variant_groups.length > 0) return null;

  const needed = p.variants_num_selectable ?? 0;
  const variants = p.variants ?? [];
  let chosen: string[] | undefined;
  if (needed > 0) {
    if (variants.length === 0 || /size|fit/i.test(p.variants_label ?? "")) return null;
    // Flavors, colors and scents: take the first option (repeated for multi-picks like a cookie trio).
    chosen = Array.from({ length: needed }, (_, i) => variants[i % variants.length].name);
  }

  const freeShipping = p.brand.free_shipping_minimum != null && p.price >= p.brand.free_shipping_minimum;
  const categoryTags = (p.categories ?? []).flatMap((c) => [c.name, ...(c.subcategories ?? []).map((s) => s.name)]);
  const tags = [
    ...new Set(
      [...categoryTags, ...(p.brand.brand_values ?? [])]
        .map((t) => t.toLowerCase())
        .flatMap((t) => [t, ...t.split(/\s*[&,/]\s*|\s+and\s+/)])
        .concat(words(p.subtitle_short ?? p.subtitle))
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  ];

  return {
    id: p.id,
    title: `${p.name} from ${p.brand.name}`,
    description: (p.subtitle_short || p.subtitle || "").trim(),
    priceCents: p.price,
    shippingCents: freeShipping ? 0 : (p.brand.shipping_price ?? 0),
    kind: "physical",
    tags,
    variants: chosen,
    restrictedStates: (p.restricted_states ?? []).map((s) => s.toUpperCase()),
  };
}

/** Fetch every page of the catalog (bounded), skipping products Santa can't send. */
export async function loadGoodyCatalog(client: GoodyClient): Promise<GiftItem[]> {
  const items: GiftItem[] = [];
  let skipped = 0;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await client.listProducts(page, PER_PAGE);
    skipped += result.skipped;
    for (const product of result.products) {
      const item = toGiftItem(product);
      if (item) items.push(item);
    }
    const seen = page * PER_PAGE;
    if (result.products.length + result.skipped < PER_PAGE) break;
    if (result.totalCount != null && seen >= result.totalCount) break;
  }
  if (skipped > 0) console.warn(`[goody] skipped ${skipped} products that didn't match the expected schema`);
  return items;
}

let cache: { items: GiftItem[]; fetchedAt: number } | undefined;
let inFlight: Promise<GiftItem[]> | undefined;

async function cachedCatalog(): Promise<GiftItem[]> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) return cache.items;
  inFlight ??= loadGoodyCatalog(getGoodyClient())
    .then((items) => {
      cache = { items, fetchedAt: Date.now() };
      return items;
    })
    .finally(() => {
      inFlight = undefined;
    });
  try {
    return await inFlight;
  } catch (err) {
    // Serve a stale catalog rather than failing a run when Goody is briefly unreachable.
    if (cache) return cache.items;
    throw err;
  }
}

export const goodyCatalog: GiftCatalog = {
  name: "goody",
  async search(opts) {
    return rankItems(await cachedCatalog(), opts, estimatedCostCents);
  },
};

/** For tests. */
export function resetGoodyCatalogCache() {
  cache = undefined;
  inFlight = undefined;
}
