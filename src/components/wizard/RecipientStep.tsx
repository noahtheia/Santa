"use client";

import { useState } from "react";
import { RELATIONSHIPS } from "@/lib/schema";
import { SOCIAL_CONNECTORS } from "@/lib/social";
import { cx, Field, TextArea, TextInput } from "../ui";
import type { Errors, RecipientDraft } from "./draft";

const SUGGESTIONS = [
  "coffee",
  "tea",
  "books",
  "cooking",
  "gaming",
  "music",
  "hiking",
  "art",
  "plants",
  "dogs",
  "cats",
  "movies",
  "fitness",
  "chocolate",
];

const RELATIONSHIP_LABELS: Record<(typeof RELATIONSHIPS)[number], string> = {
  myself: "Me",
  friend: "A friend",
  family: "Family",
  partner: "Partner",
  coworker: "Coworker",
  other: "Someone else",
};

export function RecipientStep({
  recipient,
  onChange,
  errors,
}: {
  recipient: RecipientDraft;
  onChange: (patch: Partial<RecipientDraft>) => void;
  errors: Errors;
}) {
  const [tab, setTab] = useState<"tell" | "connect">("tell");
  const [pending, setPending] = useState("");
  const isSelf = recipient.relationship === "myself";

  function addInterest(raw: string) {
    const value = raw.trim().toLowerCase();
    if (!value || recipient.interests.includes(value) || recipient.interests.length >= 15) return;
    onChange({ interests: [...recipient.interests, value] });
  }

  function removeInterest(value: string) {
    onChange({ interests: recipient.interests.filter((i) => i !== value) });
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-bold text-ink">Who&apos;s the gift for?</h2>
        <p className="mt-1 text-ink-muted">Santa does better with a little detail.</p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-ink">This gift is for</legend>
        <div className="flex flex-wrap gap-2">
          {RELATIONSHIPS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={recipient.relationship === r}
              onClick={() => onChange({ relationship: r })}
              className={cx(
                "rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                recipient.relationship === r
                  ? "border-pine bg-pine text-white"
                  : "border-ink/15 bg-white text-ink hover:border-pine/40",
              )}
            >
              {RELATIONSHIP_LABELS[r]}
            </button>
          ))}
        </div>
      </fieldset>

      <Field
        label={isSelf ? "Your first name" : "Their first name"}
        htmlFor="recipient-name"
        error={errors["recipient.name"]}
      >
        <TextInput
          id="recipient-name"
          value={recipient.name}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder="Alex"
          autoComplete="off"
          aria-invalid={!!errors["recipient.name"]}
        />
      </Field>

      <div>
        <div role="tablist" aria-label="How Santa learns about them" className="mb-4 flex gap-1 rounded-full bg-pine-light p-1">
          {(
            [
              ["tell", "Tell Santa"],
              ["connect", "Connect accounts"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cx(
                "flex-1 rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                tab === id ? "bg-white text-pine shadow-sm" : "text-pine/70 hover:text-pine",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "tell" ? (
          <div className="flex flex-col gap-5" role="tabpanel">
            <Field
              label={isSelf ? "What are you into?" : "What are they into?"}
              htmlFor="interest-input"
              error={errors["recipient.interests"]}
              hint="Press Enter after each one."
            >
              <div
                className={cx(
                  "flex flex-wrap items-center gap-2 rounded-xl border bg-white px-2.5 py-2 focus-within:border-pine focus-within:ring-2 focus-within:ring-pine/20",
                  errors["recipient.interests"] ? "border-santa-red" : "border-ink/15",
                )}
              >
                {recipient.interests.map((interest) => (
                  <span
                    key={interest}
                    className="inline-flex items-center gap-1 rounded-full bg-pine-light py-1 pl-3 pr-1 text-sm text-pine"
                  >
                    {interest}
                    <button
                      type="button"
                      onClick={() => removeInterest(interest)}
                      className="rounded-full px-1.5 text-pine/60 hover:bg-pine/10 hover:text-pine"
                      aria-label={`Remove ${interest}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  id="interest-input"
                  value={pending}
                  onChange={(e) => setPending(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addInterest(pending);
                      setPending("");
                    } else if (e.key === "Backspace" && !pending && recipient.interests.length) {
                      removeInterest(recipient.interests[recipient.interests.length - 1]);
                    }
                  }}
                  onBlur={() => {
                    addInterest(pending);
                    setPending("");
                  }}
                  placeholder={recipient.interests.length ? "" : "e.g. coffee, hiking, sci-fi"}
                  className="min-w-32 flex-1 bg-transparent px-1 py-1 text-ink placeholder:text-ink-muted/70 focus:outline-none"
                />
              </div>
            </Field>
            <div className="-mt-2 flex flex-wrap gap-2">
              {SUGGESTIONS.filter((s) => !recipient.interests.includes(s)).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => addInterest(s)}
                  className="rounded-full border border-dashed border-ink/20 px-3 py-1 text-sm text-ink-muted hover:border-pine hover:text-pine"
                >
                  + {s}
                </button>
              ))}
            </div>

            <Field
              label={isSelf ? "Anything else about you?" : "Anything else about them?"}
              htmlFor="recipient-about"
              hint="Optional. Hobbies, favorite things, what they've been talking about lately."
            >
              <TextArea
                id="recipient-about"
                value={recipient.about}
                onChange={(e) => onChange({ about: e.target.value })}
                placeholder="Just got into making pour-over coffee and loves cozy mystery novels."
              />
            </Field>

            <Field
              label="Anything Santa should avoid?"
              htmlFor="recipient-avoid"
              hint="Optional. Allergies, dislikes, or things they already have plenty of."
            >
              <TextInput
                id="recipient-avoid"
                value={recipient.avoid}
                onChange={(e) => onChange({ avoid: e.target.value })}
                placeholder="No nuts, not a fan of candles"
              />
            </Field>
          </div>
        ) : (
          <div className="flex flex-col gap-3" role="tabpanel">
            <p className="text-sm text-ink-muted">
              {isSelf
                ? "Connect your accounts and Santa will learn your interests from them."
                : "Accounts can only be connected by their owner. Soon you'll be able to send them an invite link to connect their own."}
            </p>
            <ul className="flex flex-col gap-2">
              {SOCIAL_CONNECTORS.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between rounded-2xl border border-ink/10 bg-white px-4 py-3"
                >
                  <div>
                    <p className="font-medium text-ink">{c.name}</p>
                    <p className="text-sm text-ink-muted">{c.signal}</p>
                  </div>
                  <span className="rounded-full bg-gold/20 px-3 py-1 text-xs font-semibold text-ink">
                    Coming soon
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-ink-muted">
              For now, add interests in{" "}
              <button type="button" className="font-semibold text-pine underline" onClick={() => setTab("tell")}>
                Tell Santa
              </button>
              .
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
