import { z } from "zod";

/**
 * A small client for Goody's Commerce API (https://developer.ongoody.com).
 * Only the endpoints Secret Santa uses; responses are validated with zod so a
 * surprise in the payload fails loudly instead of corrupting a charge.
 */

const BASE_URLS = {
  sandbox: "https://api.sandbox.ongoody.com",
  production: "https://api.ongoody.com",
} as const;

export type GoodyEnv = keyof typeof BASE_URLS;

export function goodyEnv(): GoodyEnv {
  return process.env.GOODY_ENV === "production" ? "production" : "sandbox";
}

export function goodyConfigured(): boolean {
  return Boolean(process.env.GOODY_API_KEY);
}

/** An error response from Goody. `status` is 0 when the request never got an answer. */
export class GoodyError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
  /** True when Goody may or may not have acted on the request (timeouts, 5xx). */
  get uncertain(): boolean {
    return this.status === 0 || this.status >= 500;
  }
}

// --- Response schemas ------------------------------------------------------

const cents = z.number().int();

export const GoodyProductSchema = z.object({
  id: z.string(),
  name: z.string(),
  brand: z.object({
    id: z.string(),
    name: z.string(),
    shipping_price: cents.nullish(),
    free_shipping_minimum: cents.nullish(),
    brand_values: z.array(z.string()).nullish(),
  }),
  subtitle: z.string().nullish(),
  subtitle_short: z.string().nullish(),
  variants_label: z.string().nullish(),
  variants_num_selectable: z.number().int().nullish(),
  variants: z.array(z.object({ id: z.string(), name: z.string() })).nullish(),
  variant_groups: z.array(z.object({ id: z.string(), name: z.string() })).nullish(),
  price: cents,
  price_is_variable: z.boolean(),
  categories: z
    .array(
      z.object({
        name: z.string(),
        subcategories: z.array(z.object({ name: z.string() })).nullish(),
      }),
    )
    .nullish(),
  restricted_states: z.array(z.string()).nullish(),
  status: z.string().nullish(),
});
export type GoodyProduct = z.infer<typeof GoodyProductSchema>;

const ProductPageSchema = z.object({
  data: z.array(z.unknown()),
  list_meta: z.object({ total_count: z.number().int() }).nullish(),
});

const PriceCartSchema = z.object({
  price_product: cents,
  price_shipping: cents,
  price_processing_fee: cents,
  price_pre_tax: cents,
  price_est_tax_high: cents,
  price_est_total_high: cents,
});
const PriceTotalSchema = z.object({
  est_tax_calculated: cents.nullish(),
  est_total_calculated: cents.nullish(),
});
// The examples name these cart_price/total_price; the schema says *_estimate. Accept both.
const PriceSchema = z
  .object({
    cart_price: PriceCartSchema.optional(),
    cart_price_estimate: PriceCartSchema.optional(),
    total_price: PriceTotalSchema.optional(),
    total_price_estimate: PriceTotalSchema.optional(),
  })
  .transform((p, ctx) => {
    const cart = p.cart_price ?? p.cart_price_estimate;
    if (!cart) {
      ctx.addIssue({ code: "custom", message: "missing cart_price" });
      return z.NEVER;
    }
    return { cart, total: p.total_price ?? p.total_price_estimate };
  });
export type GoodyPrice = z.infer<typeof PriceSchema>;

export const GoodyOrderSchema = z.object({
  id: z.string(),
  status: z.string(),
  reference_id: z.string().nullish(),
  shipments: z
    .array(
      z.object({
        status: z.string().nullish(),
        tracking_carrier: z.string().nullish(),
        shipped_at: z.string().nullish(),
        delivered_at: z.string().nullish(),
        delivery_eta: z.string().nullish(),
      }),
    )
    .nullish(),
  amounts: z
    .object({
      amount_product: cents.nullish(),
      amount_shipping: cents.nullish(),
      amount_processing_fee: cents.nullish(),
      amount_tax: cents.nullish(),
      amount_total: cents.nullish(),
    })
    .nullish(),
});
export type GoodyOrder = z.infer<typeof GoodyOrderSchema>;

const OrderBatchSchema = z.object({
  id: z.string(),
  send_status: z.string(),
  customer_reference_id: z.string().nullish(),
  orders_preview: z.array(GoodyOrderSchema).nullish(),
});
export type GoodyOrderBatch = z.infer<typeof OrderBatchSchema>;

const CardsSchema = z.object({
  data: z.array(z.object({ id: z.string(), occasions: z.array(z.string()).nullish() })),
});

// --- Request types ---------------------------------------------------------

export interface GoodyMailingAddress {
  first_name?: string;
  last_name?: string;
  address_1: string;
  address_2?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: "US";
}

export interface GoodyRecipient {
  first_name: string;
  last_name?: string;
  email?: string;
  mailing_address?: GoodyMailingAddress;
}

export interface GoodyCart {
  items: { product_id: string; quantity: number; variants?: string[] }[];
}

export interface GoodyOrderBatchInput {
  from_name: string;
  message?: string;
  card_id?: string;
  send_method: "direct_send" | "link_multiple_custom_list" | "email_and_link";
  recipients: GoodyRecipient[];
  cart: GoodyCart;
  payment_method_id?: string;
  customer_reference_id?: string;
  notifications_enabled?: boolean;
}

// --- Client ----------------------------------------------------------------

const TIMEOUT_MS = 20_000;

export function createGoodyClient({
  apiKey,
  baseUrl,
  fetchImpl = fetch,
}: {
  apiKey: string;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}) {
  async function request<T>(schema: z.ZodType<T>, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new GoodyError(`Goody request failed: ${(err as Error).message}`, 0);
    }
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const message = (data as { error?: unknown } | null)?.error;
      throw new GoodyError(typeof message === "string" ? message : `Goody returned ${res.status}`, res.status);
    }
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      throw new GoodyError(`Unexpected response from Goody ${method} ${path}: ${parsed.error.message}`, res.status);
    }
    return parsed.data;
  }

  return {
    /** One page of the catalog. Products that don't match the schema are skipped, not fatal. */
    async listProducts(page: number, perPage = 100) {
      const query = new URLSearchParams({ page: String(page), per_page: String(perPage), country_code: "US" });
      const result = await request(ProductPageSchema, "GET", `/v1/products?${query}`);
      const products: GoodyProduct[] = [];
      let skipped = 0;
      for (const raw of result.data) {
        const p = GoodyProductSchema.safeParse(raw);
        if (p.success) products.push(p.data);
        else skipped++;
      }
      return { products, skipped, totalCount: result.list_meta?.total_count ?? null };
    },

    priceOrderBatch(input: Pick<GoodyOrderBatchInput, "recipients" | "cart" | "send_method">) {
      return request(PriceSchema, "POST", "/v1/order_batches/price", input);
    },

    createOrderBatch(input: GoodyOrderBatchInput) {
      return request(OrderBatchSchema, "POST", "/v1/order_batches", input);
    },

    /** For recovering after a create that timed out: Goody's documented lookup. */
    async findOrderBatchByReference(customerReferenceId: string) {
      const query = new URLSearchParams({ customer_reference_id: customerReferenceId });
      const result = await request(z.object({ data: z.array(OrderBatchSchema) }), "GET", `/v1/order_batches?${query}`);
      return result.data[0] ?? null;
    },

    getOrder(id: string) {
      return request(GoodyOrderSchema, "GET", `/v1/orders/${encodeURIComponent(id)}`);
    },

    cancelOrder(id: string) {
      return request(GoodyOrderSchema, "POST", `/v1/orders/${encodeURIComponent(id)}/cancel`);
    },

    async listCards() {
      return (await request(CardsSchema, "GET", "/v1/cards?per_page=100")).data;
    },
  };
}

export type GoodyClient = ReturnType<typeof createGoodyClient>;

let cached: { key: string; client: GoodyClient } | undefined;

export function getGoodyClient(): GoodyClient {
  const apiKey = process.env.GOODY_API_KEY;
  if (!apiKey) throw new Error("GOODY_API_KEY is not set");
  const key = `${goodyEnv()}:${apiKey}`;
  if (cached?.key !== key) {
    cached = { key, client: createGoodyClient({ apiKey, baseUrl: BASE_URLS[goodyEnv()] }) };
  }
  return cached.client;
}
