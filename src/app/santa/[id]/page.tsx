import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SantaStatusView } from "@/components/SantaStatusView";
import { Card } from "@/components/ui";
import { refreshFulfillment } from "@/lib/order-updates";
import { getSanta } from "@/lib/store";
import { toPublicSanta } from "@/lib/types";

export const metadata: Metadata = { title: "Your Secret Santa" };

export default function SantaPage({ params }: PageProps<"/santa/[id]">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-2xl px-6 pb-16">
          <Card className="text-center text-ink-muted">Checking in with Santa…</Card>
        </div>
      }
    >
      <SantaLoader params={params} />
    </Suspense>
  );
}

async function SantaLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const santa = await getSanta(id);
  if (!santa) notFound();
  return <SantaStatusView initial={toPublicSanta(await refreshFulfillment(santa))} />;
}
