"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SERVICE_FEE_LABEL, type PriceBreakdown } from "@/lib/pricing";
import type { PublicSanta } from "@/lib/types";
import { Card, cx, formatUsd, GiftIcon } from "./ui";

const POLL_MS = 1500;
/** Once ordered, check for shipping news now and then (the server throttles partner calls). */
const TRACKING_POLL_MS = 60_000;

export function SantaStatusView({ initial }: { initial: PublicSanta }) {
  const [santa, setSanta] = useState(initial);
  const [revealed, setRevealed] = useState(false);
  const inProgress = santa.status === "pending" || santa.status === "shopping";
  const inTransit =
    santa.status === "ordered" && !!santa.shipping && santa.shipping.state !== "delivered";
  const pollMs = inProgress ? POLL_MS : inTransit ? TRACKING_POLL_MS : undefined;

  useEffect(() => {
    if (!pollMs) return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/santas/${santa.id}`, { cache: "no-store" });
      if (res.ok) setSanta(await res.json());
    }, pollMs);
    return () => clearInterval(timer);
  }, [pollMs, santa.id]);

  return (
    <div className="mx-auto w-full max-w-2xl px-6 pb-16">
      {inProgress && <Shopping santa={santa} />}
      {santa.status === "ordered" && (
        <Ordered santa={santa} revealed={revealed || !santa.surprise} onReveal={() => setRevealed(true)} />
      )}
      {santa.status === "failed" && <Failed santa={santa} />}
    </div>
  );
}

function Shopping({ santa }: { santa: PublicSanta }) {
  const steps = [
    { label: "Picking the perfect gift", done: !!santa.gift },
    { label: "Paying with your card", done: !!santa.price },
    { label: "Placing the order", done: false },
  ];
  const current = steps.findIndex((s) => !s.done);
  return (
    <Card className="text-center">
      <GiftIcon className="mx-auto mb-4 h-14 w-14 animate-bounce text-santa-red" />
      <h1 className="text-2xl font-bold text-ink">Santa is shopping for {santa.recipientName}…</h1>
      <p className="mt-2 text-ink-muted">This usually takes less than a minute.</p>
      <ol className="mx-auto mt-8 flex max-w-xs flex-col gap-3 text-left">
        {steps.map((s, i) => (
          <li key={s.label} className="flex items-center gap-3">
            <span
              className={cx(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                s.done
                  ? "bg-pine text-white"
                  : i === current
                    ? "animate-pulse bg-santa-red/15 text-santa-red"
                    : "bg-ink/10 text-ink-muted",
              )}
            >
              {s.done ? "✓" : i + 1}
            </span>
            <span className={s.done || i === current ? "text-ink" : "text-ink-muted"}>{s.label}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function Ordered({
  santa,
  revealed,
  onReveal,
}: {
  santa: PublicSanta;
  revealed: boolean;
  onReveal: () => void;
}) {
  const gift = santa.gift;
  const { label, detail } = shippingStatus(santa);
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <p className="text-sm font-semibold uppercase tracking-widest text-santa-red">{label}</p>
        <h1 className="mt-2 text-3xl font-bold text-ink">Santa found a gift for {santa.recipientName}!</h1>
        <p className="mt-2 text-ink-muted">{detail}</p>

        {gift &&
          (revealed ? (
            <div className="mt-6 rounded-2xl bg-pine-light p-5">
              <p className="text-xl font-semibold text-pine">{gift.title}</p>
              <p className="mt-1 text-ink">{gift.description}</p>
              <p className="mt-3 text-sm text-ink-muted">
                <span className="font-medium text-ink">Why Santa picked it:</span> {gift.reason}
              </p>
            </div>
          ) : (
            <div className="mt-6 flex flex-col items-start gap-3 rounded-2xl border border-dashed border-pine/30 p-5">
              <p className="text-ink">It&apos;s a surprise! You asked us not to show the gift.</p>
              <button type="button" onClick={onReveal} className="text-sm font-semibold text-pine underline">
                Reveal it anyway
              </button>
            </div>
          ))}
      </Card>

      {gift && revealed && (
        <Card className="border-gold/40 bg-[#fffdf7]">
          <p className="mb-2 text-sm font-medium text-ink-muted">Santa&apos;s note</p>
          <p className="whitespace-pre-line font-serif text-lg leading-8 text-ink">{gift.giftNote}</p>
        </Card>
      )}

      {santa.price && <Receipt price={santa.price} budgetCents={santa.budgetCents} orderId={santa.orderId} />}

      <Link href="/santa/new" className="self-start text-sm font-semibold text-pine hover:underline">
        Start another Secret Santa →
      </Link>
    </div>
  );
}

const ETA_FORMAT = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** "Arriving Tue, Dec 23" for a date the partner sent, or undefined if it isn't one. */
function arriving(eta: string | undefined): string | undefined {
  if (!eta) return undefined;
  const when = Date.parse(eta);
  return Number.isNaN(when) ? undefined : `Arriving ${ETA_FORMAT.format(when)}`;
}

function shippingStatus(santa: PublicSanta): { label: string; detail: string } {
  const shipping = santa.shipping;
  const to = santa.shipToCityState;
  const via = shipping?.carrier ? ` with ${shipping.carrier}` : "";
  const eta = arriving(shipping?.eta);
  switch (shipping?.state) {
    case "delivered":
      return { label: "Delivered", detail: `Delivered to ${to}` };
    case "shipped":
      return { label: "Shipped", detail: [`Shipped${via} to ${to}`, eta].filter(Boolean).join(" · ") };
    default:
      return {
        label: "On its way",
        detail: `${eta ?? santa.estimatedDelivery ?? "We'll update this page when it ships"} · Shipping to ${to}`,
      };
  }
}

function Receipt({
  price,
  budgetCents,
  orderId,
}: {
  price: PriceBreakdown;
  budgetCents: number;
  orderId?: string;
}) {
  const rows: [string, number][] = [
    ["Gift", price.itemCents],
    ["Shipping", price.shippingCents],
  ];
  if (price.handlingCents) rows.push(["Handling", price.handlingCents]);
  if (price.taxCents) rows.push(["Sales tax", price.taxCents]);
  rows.push([`Service fee (${SERVICE_FEE_LABEL})`, price.serviceFeeCents]);
  return (
    <Card className="text-sm">
      <p className="mb-3 font-medium text-ink-muted">Receipt</p>
      <dl className="flex flex-col gap-2">
        {rows.map(([label, cents]) => (
          <div key={label} className="flex justify-between">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="text-ink">{cents === 0 ? "Free" : formatUsd(cents)}</dd>
          </div>
        ))}
        <div className="mt-1 flex items-baseline justify-between border-t border-ink/10 pt-3">
          <dt className="font-semibold text-ink">Total charged</dt>
          <dd className="text-lg font-semibold text-ink">
            {formatUsd(price.totalCents)}
            <span className="ml-1 text-sm font-normal text-ink-muted">of {formatUsd(budgetCents)} budget</span>
          </dd>
        </div>
        {orderId && (
          <div className="flex justify-between pt-1">
            <dt className="text-ink-muted">Order</dt>
            <dd className="truncate font-mono text-ink">{orderId}</dd>
          </div>
        )}
      </dl>
    </Card>
  );
}

function Failed({ santa }: { santa: PublicSanta }) {
  return (
    <Card>
      <h1 className="text-2xl font-bold text-ink">Santa hit a snag</h1>
      <p className="mt-2 text-ink">{santa.error}</p>
      <Link
        href="/santa/new"
        className="mt-6 inline-flex rounded-full bg-santa-red px-5 py-2.5 text-sm font-semibold text-white hover:bg-santa-red-dark"
      >
        Try again
      </Link>
    </Card>
  );
}
