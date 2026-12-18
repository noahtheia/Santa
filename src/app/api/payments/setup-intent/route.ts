import { createSetupIntent, paymentMode } from "@/lib/payments";

export async function POST() {
  if (paymentMode() !== "stripe") {
    return Response.json({ error: "Stripe is not configured" }, { status: 400 });
  }
  return Response.json(await createSetupIntent());
}
