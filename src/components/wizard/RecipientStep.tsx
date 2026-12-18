"use client";

import { useState } from "react";
import { RELATIONSHIPS } from "@/lib/schema";
import { cx, Field, TextArea, TextInput } from "../ui";
import type { Errors, RecipientDraft } from "./draft";
import { SocialPanel, type SocialConfig } from "./SocialPanel";

const MAX_INTERESTS = 15;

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
  social,
}: {
  recipient: RecipientDraft;
  onChange: (patch: Partial<RecipientDraft>) => void;
  errors: Errors;
  social: SocialConfig;
}) {
  const [pending, setPending] = useState("");
  const isSelf = recipient.relationship === "myself";

  function addInterests(raw: string[]) {
    const next = [...recipient.interests];
    for (const item of raw) {
      const value = item.trim().toLowerCase().slice(0, 40);
      if (value && !next.includes(value) && next.length < MAX_INTERESTS) next.push(value);
    }
    if (next.length !== recipient.interests.length) onChange({ interests: next });
  }

  const addInterest = (raw: string) => addInterests([raw]);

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

      <SocialPanel
        config={social}
        isSelf={isSelf}
        interests={recipient.interests}
        about={recipient.about}
        onAddInterests={addInterests}
        onSetAbout={(about) => onChange({ about })}
      />

      <Field
        label={isSelf ? "What are you into?" : "What are they into?"}
        htmlFor="interest-input"
        error={errors["recipient.interests"]}
        hint={
          recipient.interests.length >= MAX_INTERESTS
            ? `That's the maximum of ${MAX_INTERESTS}.`
            : "Press Enter after each one."
        }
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
      <div className="-mt-4 flex flex-wrap gap-2">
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
          maxLength={1000}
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
          maxLength={500}
          onChange={(e) => onChange({ avoid: e.target.value })}
          placeholder="No nuts, not a fan of candles"
        />
      </Field>
    </div>
  );
}
