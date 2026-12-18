"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PublicSanta } from "@/lib/types";
import { Card, cx, formatUsd, GiftIcon } from "./ui";

const POLL_MS = 1500;

export function SantaStatusView({ initial }: { initial: PublicSanta }) {
  const [santa, setSanta] = useState(initial);
  const [revealed, setRevealed] = useState(false);
  const inProgress = santa.status === "pending" || santa.status === "shopping";

  useEffect(() => {
    if (!inProgress) return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/santas/${santa.id}`, { cache: "no-store" });
      if (res.ok) setSanta(await res.json());
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [inProgress, santa.id]);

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
    { label: "Paying with your card", done: santa.totalCents !== undefined },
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
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <p className="text-sm font-semibold uppercase tracking-widest text-santa-red">On its way</p>
        <h1 className="mt-2 text-3xl font-bold text-ink">Santa found a gift for {santa.recipientName}!</h1>
        <p className="mt-2 text-ink-muted">
          {santa.estimatedDelivery} · Shipping to {santa.shipToCityState}
        </p>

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
          <p className="mb-2 text-sm font-medium text-ink-muted">The note in the box</p>
          <p className="whitespace-pre-line font-serif text-lg leading-8 text-ink">{gift.giftNote}</p>
        </Card>
      )}

      <dl className="grid grid-cols-2 gap-4 text-sm">
        <div className="rounded-2xl border border-ink/10 bg-white p-4">
          <dt className="text-ink-muted">Charged</dt>
          <dd className="mt-1 text-lg font-semibold text-ink">
            {santa.totalCents !== undefined ? formatUsd(santa.totalCents) : "-"}
            <span className="ml-1 text-sm font-normal text-ink-muted">of {formatUsd(santa.budgetCents)}</span>
          </dd>
        </div>
        <div className="rounded-2xl border border-ink/10 bg-white p-4">
          <dt className="text-ink-muted">Order</dt>
          <dd className="mt-1 truncate font-mono text-ink">{santa.orderId}</dd>
        </div>
      </dl>

      <Link href="/santa/new" className="self-start text-sm font-semibold text-pine hover:underline">
        Start another Secret Santa →
      </Link>
    </div>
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
