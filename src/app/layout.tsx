import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { GiftIcon } from "@/components/ui";
import { paymentMode } from "@/lib/payments";
import { getFulfillment } from "@/lib/providers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Secret Santa",
  description: "Tell Santa about someone, set a budget, and a surprise gift shows up at their door.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const banner =
    paymentMode() === "mock"
      ? "no cards are charged and no real orders are placed."
      : !getFulfillment().live
        ? "orders go to a test store and nothing ships. Use a Stripe test card."
        : undefined;
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        {banner && (
          <div className="bg-gold/20 px-4 py-2 text-center text-sm text-ink">
            <strong>Test mode:</strong> {banner}
          </div>
        )}
        <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
          <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight text-pine">
            <GiftIcon className="h-7 w-7 text-santa-red" />
            Secret Santa
          </Link>
          <Link
            href="/santa/new"
            className="rounded-full px-4 py-2 text-sm font-semibold text-pine hover:bg-pine/5"
          >
            Start one
          </Link>
        </header>
        <main className="flex flex-1 flex-col">{children}</main>
        <footer className="mx-auto w-full max-w-5xl px-6 py-8 text-sm text-ink-muted">
          Made with care at the North Pole (and in a code editor).
        </footer>
      </body>
    </html>
  );
}
