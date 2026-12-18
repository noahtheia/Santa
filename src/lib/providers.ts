import { mockFulfillment, type FulfillmentProvider } from "./fulfillment";
import { mockCatalog, type GiftCatalog } from "./gifts/catalog";
import { goodyCatalog } from "./goody/catalog";
import { goodyConfigured } from "./goody/client";
import { goodyFulfillment } from "./goody/fulfillment";

/**
 * Which catalog and fulfillment partner to use. Goody is used when
 * GOODY_API_KEY is set; FULFILLMENT_PROVIDER=mock|goody forces one.
 */
export function fulfillmentMode(): "goody" | "mock" {
  const forced = process.env.FULFILLMENT_PROVIDER;
  if (forced === "goody" || forced === "mock") return forced;
  return goodyConfigured() ? "goody" : "mock";
}

export function getCatalog(): GiftCatalog {
  return fulfillmentMode() === "goody" ? goodyCatalog : mockCatalog;
}

export function getFulfillment(): FulfillmentProvider {
  return fulfillmentMode() === "goody" ? goodyFulfillment : mockFulfillment;
}

/** The provider an existing order was placed with, whatever the current setting. */
export function fulfillmentByName(name: string | undefined): FulfillmentProvider | undefined {
  if (name === "goody") return goodyFulfillment;
  if (name === "mock") return mockFulfillment;
  return undefined;
}
