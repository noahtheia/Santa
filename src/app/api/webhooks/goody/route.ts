import { Webhook, WebhookVerificationError } from "svix";
import { z } from "zod";
import { GoodyOrderSchema } from "@/lib/goody/client";
import { orderUpdateFrom } from "@/lib/goody/fulfillment";
import { applyOrderUpdate } from "@/lib/order-updates";
import { findSantaByOrderId } from "@/lib/store";

/**
 * Goody order events (sent through Svix). Subscribe to order.shipped,
 * order.delivered, order.canceled and order.refunded, and set
 * GOODY_WEBHOOK_SECRET to the endpoint's signing secret.
 */
const HANDLED = new Set(["order.shipped", "order.delivered", "order.canceled", "order.refunded"]);

const EventSchema = z.object({ event_type: z.string(), data: z.unknown() });

export async function POST(request: Request) {
  const secret = process.env.GOODY_WEBHOOK_SECRET;
  if (!secret) return Response.json({ error: "Webhooks are not configured" }, { status: 503 });

  // Verify against the raw body; parsing first would change the bytes that were signed.
  const body = await request.text();
  try {
    // Throws unless the signature matches; returns nothing (svix 2.x), so parse the body below.
    new Webhook(secret).verify(body, {
      "svix-id": request.headers.get("svix-id") ?? "",
      "svix-timestamp": request.headers.get("svix-timestamp") ?? "",
      "svix-signature": request.headers.get("svix-signature") ?? "",
    });
  } catch (err) {
    if (err instanceof WebhookVerificationError) {
      return Response.json({ error: "Invalid signature" }, { status: 401 });
    }
    throw err;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const event = EventSchema.safeParse(payload);
  if (!event.success || !HANDLED.has(event.data.event_type)) {
    return Response.json({ ok: true, ignored: true });
  }
  const order = GoodyOrderSchema.safeParse(event.data.data);
  if (!order.success) {
    console.warn("[goody webhook] unexpected order payload:", order.error.message);
    return Response.json({ ok: true, ignored: true });
  }

  const santa = await findSantaByOrderId(order.data.id);
  if (!santa) return Response.json({ ok: true, ignored: true });

  await applyOrderUpdate(santa.id, orderUpdateFrom(order.data, event.data.event_type));
  return Response.json({ ok: true });
}
