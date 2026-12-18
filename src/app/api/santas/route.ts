import { randomUUID } from "crypto";
import { after } from "next/server";
import { z } from "zod";
import { PaymentError, verifyPaymentSetup } from "@/lib/payments";
import { runSecretSanta } from "@/lib/santa";
import { CreateSantaSchema } from "@/lib/schema";
import { createSanta } from "@/lib/store";

// Shopping runs after the response is sent; give it room for the Claude call.
export const maxDuration = 60;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = CreateSantaSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Please check the form", issues: z.flattenError(parsed.error).fieldErrors },
      { status: 400 },
    );
  }
  const input = parsed.data;

  try {
    await verifyPaymentSetup(input.payment);
  } catch (err) {
    if (err instanceof PaymentError) {
      return Response.json({ error: err.message }, { status: 402 });
    }
    throw err;
  }

  const now = new Date().toISOString();
  const santa = await createSanta({
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    status: "pending",
    ...input,
  });

  // TODO(production): `after` is best-effort. Move this to a durable job queue
  // before real money is involved, so a crash mid-run is retried.
  after(() => runSecretSanta(santa.id));

  return Response.json({ id: santa.id }, { status: 201 });
}
