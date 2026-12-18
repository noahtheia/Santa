import type { GiftItem } from "../types";

/**
 * Where gift candidates come from: the mock catalog below, or Goody's catalog
 * (src/lib/goody/catalog.ts) when GOODY_API_KEY is set.
 */
export interface GiftCatalog {
  name: string;
  /** Candidates whose estimated cost fits `maxCostCents`, most relevant first. */
  search(opts: GiftSearch): Promise<GiftItem[]>;
}

export interface GiftSearch {
  interests: string[];
  avoid: string;
  /** The most Santa can spend before the service fee (see maxSubtotalWithinBudget). */
  maxCostCents: number;
  /** Digital gifts are delivered by email, so they need a recipient email. */
  allowDigital: boolean;
  limit: number;
  /** Two-letter state the gift ships to; items restricted there are left out. */
  shipState?: string;
  /** Items already ruled out, e.g. because a live quote came in over budget. */
  excludeIds?: string[];
}

/** Rank items for a search: drop what doesn't fit, most relevant (then priciest) first. */
export function rankItems(
  items: GiftItem[],
  opts: GiftSearch,
  estimatedCost: (item: GiftItem) => number = subtotalCents,
): GiftItem[] {
  const excluded = new Set(opts.excludeIds ?? []);
  const state = opts.shipState?.toUpperCase();
  return items
    .filter((item) => !excluded.has(item.id))
    .filter((item) => estimatedCost(item) <= opts.maxCostCents)
    .filter((item) => opts.allowDigital || item.kind !== "digital")
    .filter((item) => !state || !item.restrictedStates?.includes(state))
    .filter((item) => !conflictsWithAvoid(item, opts.avoid))
    .map((item) => ({ item, score: relevance(item, opts.interests) }))
    .sort((a, b) => b.score - a.score || subtotalCents(b.item) - subtotalCents(a.item))
    .slice(0, opts.limit)
    .map(({ item }) => item);
}

/** What Santa spends on an item: price + shipping (before the service fee). */
export const subtotalCents = (item: GiftItem) => item.priceCents + item.shippingCents;

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

/** How well an item matches the recipient's interests. 0 = no signal. */
export function relevance(item: GiftItem, interests: string[]): number {
  const haystack = new Set([...item.tags, ...words(item.title)]);
  let score = 0;
  for (const raw of interests) {
    const interest = raw.toLowerCase().trim();
    if (item.tags.includes(interest)) {
      score += 3;
      continue;
    }
    for (const w of words(interest)) {
      if (haystack.has(w) || item.tags.some((t) => t.startsWith(w) || w.startsWith(t))) {
        score += 1;
      }
    }
  }
  if (item.tags.includes("anyone")) score += 0.25; // safe crowd-pleaser
  return score;
}

/** True if the item mentions something the recipient should not get. */
export function conflictsWithAvoid(item: GiftItem, avoid: string): boolean {
  const avoidWords = words(avoid).filter((w) => w.length >= 4);
  if (avoidWords.length === 0) return false;
  const text = [item.title, item.description, ...item.tags].join(" ").toLowerCase();
  return avoidWords.some((w) => text.includes(w));
}

/**
 * MOCK CATALOG: titles and prices are placeholders so the flow works end to
 * end without a fulfillment partner. Nothing here is a real product listing.
 */
const MOCK_ITEMS: GiftItem[] = [
  // Digital gifts, delivered by email (only offered when an email is given).
  { id: "donation-20", title: "A $20 donation in their name", description: "A donation to a cause matched to their interests, with a card telling them about it.", priceCents: 2000, shippingCents: 0, kind: "digital", tags: ["giving", "charity", "animals", "environment", "community"] },
  { id: "ebook-bundle", title: "E-book bundle", description: "Three e-books picked to match their taste, delivered by email.", priceCents: 1800, shippingCents: 0, kind: "digital", tags: ["books", "reading", "literature", "classics", "fiction"] },

  // Physical gifts
  { id: "stickers", title: "Illustrated sticker pack", description: "A pack of weatherproof vinyl stickers for laptops and water bottles.", priceCents: 600, shippingCents: 150, kind: "physical", tags: ["art", "laptops", "anyone"] },
  { id: "guitar-picks", title: "Guitar pick tin", description: "A tin of assorted-gauge guitar picks with fun designs.", priceCents: 800, shippingCents: 300, kind: "physical", tags: ["music", "guitar"] },
  { id: "socks", title: "Fun patterned socks", description: "Cozy cotton socks with a playful pattern.", priceCents: 900, shippingCents: 350, kind: "physical", tags: ["fashion", "cozy", "anyone"] },
  { id: "cat-toys", title: "Catnip toy trio", description: "Three handmade catnip toys for a feline friend.", priceCents: 1000, shippingCents: 400, kind: "physical", tags: ["cats", "pets", "animals"] },
  { id: "tech-kit", title: "Cable organizer tech kit", description: "A zip pouch with cable ties and cord organizers.", priceCents: 1000, shippingCents: 400, kind: "physical", tags: ["tech", "gadgets", "travel", "organization"] },
  { id: "seed-kit", title: "Heirloom seed starter kit", description: "Herb and flower seeds with biodegradable pots.", priceCents: 1100, shippingCents: 400, kind: "physical", tags: ["gardening", "plants", "outdoors", "cooking"] },
  { id: "tea", title: "Loose-leaf tea tasting set", description: "Six small tins of loose-leaf tea, from green to rooibos.", priceCents: 1200, shippingCents: 450, kind: "physical", tags: ["tea", "wellness", "cozy"] },
  { id: "novel", title: "Bestselling paperback novel", description: "A recent paperback picked to match their favorite genres.", priceCents: 1200, shippingCents: 400, kind: "physical", tags: ["books", "reading", "fiction"] },
  { id: "brick-set", title: "Mini brick-building set", description: "A small building-brick set that makes a desk-sized model.", priceCents: 1200, shippingCents: 400, kind: "physical", tags: ["lego", "building", "toys", "kids"] },
  { id: "lip-hand", title: "Lip balm & hand cream set", description: "A winter skincare duo with a light, clean scent.", priceCents: 1200, shippingCents: 400, kind: "physical", tags: ["beauty", "skincare", "self-care"] },
  { id: "chocolate", title: "Artisan chocolate bar trio", description: "Three small-batch chocolate bars in seasonal flavors.", priceCents: 1300, shippingCents: 500, kind: "physical", tags: ["chocolate", "sweets", "foodie", "anyone"] },
  { id: "coffee", title: "Single-origin coffee sampler", description: "Three small bags of single-origin beans from different regions.", priceCents: 1400, shippingCents: 500, kind: "physical", tags: ["coffee", "caffeine", "foodie"] },
  { id: "mousepad", title: "XL gaming mouse pad", description: "A desk-sized stitched-edge mouse pad.", priceCents: 1400, shippingCents: 400, kind: "physical", tags: ["gaming", "video games", "tech", "pc"] },
  { id: "travel-journal", title: "Travel journal", description: "A linen-bound journal with maps and prompts for trips.", priceCents: 1400, shippingCents: 400, kind: "physical", tags: ["travel", "writing", "journaling"] },
  { id: "puzzle", title: "1000-piece jigsaw puzzle", description: "An illustrated puzzle that looks great framed afterwards.", priceCents: 1500, shippingCents: 500, kind: "physical", tags: ["puzzles", "games", "art", "cozy"] },
  { id: "beanie", title: "Knit winter beanie", description: "A soft ribbed beanie for cold-weather adventures.", priceCents: 1500, shippingCents: 400, kind: "physical", tags: ["fashion", "outdoors", "winter", "hiking"] },
  { id: "vinyl-care", title: "Vinyl record care kit", description: "A brush, cleaning fluid and inner sleeves for record collectors.", priceCents: 1500, shippingCents: 400, kind: "physical", tags: ["music", "vinyl", "records"] },
  { id: "popcorn", title: "Movie-night popcorn kit", description: "Popping kernels with three seasoning blends.", priceCents: 1500, shippingCents: 500, kind: "physical", tags: ["movies", "film", "snacks", "tv"] },
  { id: "cookbook", title: "Weeknight cookbook", description: "Fast, reliable recipes for busy evenings.", priceCents: 1600, shippingCents: 400, kind: "physical", tags: ["cooking", "baking", "food", "foodie"] },
  { id: "dog-toys", title: "Durable dog toy bundle", description: "Tough chew and tug toys for a happy pup.", priceCents: 1600, shippingCents: 500, kind: "physical", tags: ["dogs", "pets", "animals"] },
  { id: "succulent", title: "Succulent in a ceramic pot", description: "A hardy succulent in a hand-glazed pot.", priceCents: 1600, shippingCents: 700, kind: "physical", tags: ["plants", "gardening", "home", "decor"] },
  { id: "sketchbook", title: "Sketchbook & fine-liner set", description: "A dot-grid sketchbook with five archival pens.", priceCents: 1700, shippingCents: 400, kind: "physical", tags: ["art", "drawing", "design", "journaling"] },
  { id: "hot-sauce", title: "Small-batch hot sauce trio", description: "Three hot sauces from mild to wild.", priceCents: 1800, shippingCents: 600, kind: "physical", tags: ["cooking", "foodie", "spicy"] },
  { id: "candle", title: "Hand-poured soy candle", description: "A wood-wick candle with a fir-and-cedar scent.", priceCents: 1800, shippingCents: 500, kind: "physical", tags: ["home", "cozy", "self-care", "decor"] },
  { id: "yoga", title: "Yoga strap & block set", description: "A cork block and cotton strap for home practice.", priceCents: 1900, shippingCents: 600, kind: "physical", tags: ["yoga", "fitness", "wellness"] },
  { id: "card-game", title: "Party card game", description: "A fast, funny card game for 3-8 players.", priceCents: 2000, shippingCents: 500, kind: "physical", tags: ["games", "board games", "party", "friends"] },
  { id: "water-bottle", title: "Insulated water bottle", description: "Keeps drinks cold for 24 hours on the trail or at the gym.", priceCents: 2200, shippingCents: 500, kind: "physical", tags: ["fitness", "hiking", "outdoors", "running"] },
];

export const mockCatalog: GiftCatalog = {
  name: "mock",
  async search(opts) {
    return rankItems(MOCK_ITEMS, opts);
  },
};

