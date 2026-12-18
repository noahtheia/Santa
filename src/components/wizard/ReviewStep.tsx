"use client";

import type { ReactNode } from "react";
import { SERVICE_FEE_LABEL } from "@/lib/pricing";
import { formatUsd } from "../ui";
import { budgetCents, type Draft } from "./draft";

function Row({ label, onEdit, children }: { label: string; onEdit: () => void; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-ink/10 py-4 last:border-0">
      <div>
        <p className="text-sm font-medium text-ink-muted">{label}</p>
        <div className="mt-1 text-ink">{children}</div>
      </div>
      <button type="button" onClick={onEdit} className="text-sm font-semibold text-pine hover:underline">
        Edit
      </button>
    </div>
  );
}

export function ReviewStep({ draft, goTo }: { draft: Draft; goTo: (step: number) => void }) {
  const { recipient, shipTo } = draft;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-2xl font-bold text-ink">Ready to send Santa shopping?</h2>
        <p className="mt-1 text-ink-muted">Double-check the details. Santa takes it from here.</p>
      </div>

      <div>
        <Row label="For" onEdit={() => goTo(0)}>
          <p className="font-medium">
            {recipient.name}
            {recipient.relationship === "myself" && " (you)"}
          </p>
          <p className="text-sm text-ink-muted">Into {recipient.interests.join(", ")}</p>
          {recipient.avoid && <p className="text-sm text-ink-muted">Avoid: {recipient.avoid}</p>}
        </Row>
        <Row label="Budget" onEdit={() => goTo(1)}>
          Up to {formatUsd(budgetCents(draft) ?? 0)}, including shipping and a {SERVICE_FEE_LABEL} service fee
        </Row>
        <Row label="Ship to" onEdit={() => goTo(2)}>
          <p>{shipTo.name}</p>
          <p className="text-sm text-ink-muted">
            {shipTo.line1}
            {shipTo.line2 && `, ${shipTo.line2}`}, {shipTo.city}, {shipTo.state.toUpperCase()} {shipTo.postalCode}
          </p>
          {shipTo.email && <p className="text-sm text-ink-muted">{shipTo.email}</p>}
          {draft.message && <p className="mt-2 text-sm italic text-ink-muted">“{draft.message}”</p>}
          {draft.surprise && <p className="mt-2 text-sm text-ink-muted">The gift stays a surprise from you too.</p>}
        </Row>
        <Row label="Payment" onEdit={() => goTo(3)}>
          {draft.payment?.mode === "stripe" ? "Card saved with Stripe" : "Test mode (no charge)"}
        </Row>
      </div>
    </div>
  );
}
