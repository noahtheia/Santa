import type { NextRequest } from "next/server";
import { refreshFulfillment } from "@/lib/order-updates";
import { getSanta } from "@/lib/store";
import { toPublicSanta } from "@/lib/types";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/santas/[id]">) {
  const { id } = await ctx.params;
  const santa = await getSanta(id);
  if (!santa) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(toPublicSanta(await refreshFulfillment(santa)));
}
