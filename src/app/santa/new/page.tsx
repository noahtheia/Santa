import type { Metadata } from "next";
import { SantaWizard } from "@/components/wizard/SantaWizard";
import { paymentMode } from "@/lib/payments";

export const metadata: Metadata = { title: "Start a Secret Santa" };

export default function NewSantaPage() {
  return (
    <SantaWizard
      paymentMode={paymentMode()}
      publishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY}
    />
  );
}
