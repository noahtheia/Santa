"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ConnectorInfo } from "@/lib/social/connectors";
import { SocialInsightsSchema, type SocialInsights } from "@/lib/social/insights";
import { normalizeLinks } from "@/lib/social/links";
import { POPUP_CHANNEL, PopupMessageSchema } from "@/lib/social/popup";
import { Button, cx, TextArea } from "../ui";

/** What the server has switched on, passed down from the page. */
export interface SocialConfig {
  /** Reading pasted profile links needs the Claude API. */
  linkReading: boolean;
  connectors: ConnectorInfo[];
}

interface Result {
  key: string;
  label: string;
  insights: SocialInsights;
}

const LINK_RESULT_KEY = "links";

export function SocialPanel({
  config,
  isSelf,
  interests,
  about,
  onAddInterests,
  onSetAbout,
}: {
  config: SocialConfig;
  isSelf: boolean;
  interests: string[];
  about: string;
  onAddInterests: (values: string[]) => void;
  onSetAbout: (value: string) => void;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [linksText, setLinksText] = useState("");
  const [reading, setReading] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [results, setResults] = useState<Result[]>([]);

  // Providers this page opened a sign-in popup for; anything else is ignored.
  const pending = useRef(new Set<string>());
  const popup = useRef<Window | null>(null);

  const upsert = useCallback((result: Result) => {
    setResults((prev) => [result, ...prev.filter((r) => r.key !== result.key)]);
  }, []);

  useEffect(() => {
    function receive(data: unknown) {
      const parsed = PopupMessageSchema.safeParse(data);
      if (!parsed.success || !pending.current.has(parsed.data.provider)) return;
      const message = parsed.data;
      pending.current.delete(message.provider);
      setConnecting((current) => (current === message.provider ? null : current));
      if (message.ok) {
        const name = config.connectors.find((c) => c.id === message.provider)?.name ?? message.provider;
        upsert({ key: message.provider, label: name, insights: message.insights });
        setConnectError(null);
      } else {
        setConnectError(message.error);
      }
    }

    const onMessage = (event: MessageEvent) => {
      if (event.origin === window.location.origin) receive(event.data);
    };
    window.addEventListener("message", onMessage);
    // The popup also broadcasts, in case the provider's page cut it off from window.opener.
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(POPUP_CHANNEL);
    if (channel) channel.onmessage = (event) => receive(event.data);
    return () => {
      window.removeEventListener("message", onMessage);
      channel?.close();
    };
  }, [config.connectors, upsert]);

  async function readLinks() {
    const { links, errors } = normalizeLinks(linksText);
    if (errors.length > 0) {
      setLinkError(errors[0]);
      return;
    }
    setReading(true);
    setLinkError(null);
    try {
      const res = await fetch("/api/social/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ links: links.map((l) => l.url) }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const message = (data as { error?: unknown } | null)?.error;
        throw new Error(typeof message === "string" ? message : "Santa couldn't read those links.");
      }
      const insights = SocialInsightsSchema.safeParse(data);
      if (!insights.success) throw new Error("Santa couldn't read those links.");
      upsert({ key: LINK_RESULT_KEY, label: "the links you shared", insights: insights.data });
    } catch (err) {
      setLinkError((err as Error).message);
    } finally {
      setReading(false);
    }
  }

  function connect(connector: ConnectorInfo) {
    setConnectError(null);
    if (popup.current && !popup.current.closed && connecting === connector.id) {
      popup.current.focus();
      return;
    }
    const width = 500;
    const height = 720;
    const left = Math.max(0, window.screenX + (window.outerWidth - width) / 2);
    const top = Math.max(0, window.screenY + (window.outerHeight - height) / 2);
    const win = window.open(
      `/api/connect/${connector.id}/start`,
      `santa-connect-${connector.id}`,
      `popup,width=${width},height=${height},left=${left},top=${top}`,
    );
    if (!win) {
      setConnectError("Your browser blocked the sign-in window. Allow pop-ups for this site and try again.");
      return;
    }
    popup.current = win;
    pending.current.add(connector.id);
    setConnecting(connector.id);
  }

  const suggestionCount = results.reduce(
    (n, r) => n + r.insights.interests.filter((i) => !interests.includes(i)).length,
    0,
  );

  return (
    <section className="rounded-2xl border border-pine/20 bg-pine-light/40">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-4 rounded-2xl px-4 py-3.5 text-left"
      >
        <span>
          <span className="block font-semibold text-pine">Get ideas from social media</span>
          <span className="block text-sm text-ink-muted">
            {suggestionCount > 0
              ? `${suggestionCount} suggested interest${suggestionCount === 1 ? "" : "s"} below`
              : isSelf
                ? "Share your profiles and Santa will suggest interests."
                : "Share their profiles and Santa will suggest interests."}
          </span>
        </span>
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className={cx("size-5 shrink-0 text-pine transition-transform", open && "rotate-180")}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 7.5l5 5 5-5" />
        </svg>
      </button>

      <div id={panelId} hidden={!open} className="flex flex-col gap-5 border-t border-pine/15 px-4 pb-4 pt-4">
        <div className="flex flex-col gap-2">
          <label htmlFor={`${panelId}-links`} className="text-sm font-medium text-ink">
            {isSelf ? "Paste links to your profiles" : "Paste links to their profiles"}
          </label>
          {config.linkReading ? (
            <>
              <TextArea
                id={`${panelId}-links`}
                rows={2}
                value={linksText}
                onChange={(e) => {
                  setLinksText(e.target.value);
                  setLinkError(null);
                }}
                placeholder={"instagram.com/alex\nletterboxd.com/alex"}
                aria-invalid={!!linkError}
                aria-describedby={`${panelId}-links-hint`}
              />
              {linkError ? (
                <p id={`${panelId}-links-hint`} className="text-sm text-santa-red" role="alert">
                  {linkError}
                </p>
              ) : (
                <p id={`${panelId}-links-hint`} className="text-sm text-ink-muted">
                  Up to 5 public profiles: Instagram, TikTok, X, Bluesky, Pinterest, Reddit, Letterboxd,
                  Goodreads and more. Instagram, TikTok and Facebook often hide profiles from visitors who
                  aren&apos;t signed in.
                </p>
              )}
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={readLinks}
                  disabled={reading || !linksText.trim()}
                >
                  {reading ? "Santa is reading…" : "Get gift ideas from these"}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-ink-muted">Reading profile links isn&apos;t switched on yet.</p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-ink">Or connect an account</p>
          <ul className="flex flex-col gap-2">
            {config.connectors.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-ink/10 bg-white px-4 py-2.5"
              >
                <div>
                  <p className="font-medium text-ink">{c.name}</p>
                  <p className="text-sm text-ink-muted">{c.signal}</p>
                </div>
                {c.available ? (
                  connecting === c.id ? (
                    <span className="flex shrink-0 items-center gap-2 text-sm text-ink-muted">
                      Waiting for {c.name}…
                      <button
                        type="button"
                        className="font-semibold text-pine underline"
                        onClick={() => setConnecting(null)}
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <Button type="button" variant="secondary" className="shrink-0 px-4 py-1.5" onClick={() => connect(c)}>
                      {results.some((r) => r.key === c.id) ? "Reconnect" : "Connect"}
                    </Button>
                  )
                ) : (
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-gold/20 px-3 py-1 text-xs font-semibold text-ink">
                    Coming soon
                  </span>
                )}
              </li>
            ))}
          </ul>
          {connectError ? (
            <p className="text-sm text-santa-red" role="alert">
              {connectError}
            </p>
          ) : (
            <p className="text-sm text-ink-muted">
              {isSelf
                ? "You'll sign in on the service's own page. Santa reads it once and doesn't stay connected."
                : "Connecting signs in to an account, so use it only if they're signing in to their own. Otherwise, paste their public profile links above."}
            </p>
          )}
        </div>

        {results.map((result) => (
          <ResultCard
            key={result.key}
            result={result}
            interests={interests}
            about={about}
            onAddInterests={onAddInterests}
            onSetAbout={onSetAbout}
            onDismiss={() => setResults((prev) => prev.filter((r) => r.key !== result.key))}
          />
        ))}

        <p className="text-xs text-ink-muted">
          Santa only uses these to suggest ideas. Nothing is saved unless you add it to the form.
        </p>
      </div>
    </section>
  );
}

function ResultCard({
  result,
  interests,
  about,
  onAddInterests,
  onSetAbout,
  onDismiss,
}: {
  result: Result;
  interests: string[];
  about: string;
  onAddInterests: (values: string[]) => void;
  onSetAbout: (value: string) => void;
  onDismiss: () => void;
}) {
  const { insights } = result;
  const remaining = insights.interests.filter((i) => !interests.includes(i));
  const summaryAdded = insights.summary !== "" && about.includes(insights.summary);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-pine/20 bg-white p-4" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-ink">Ideas from {result.label}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="-mr-1 -mt-1 rounded-full px-2 text-ink-muted hover:bg-ink/5 hover:text-ink"
          aria-label={`Dismiss ideas from ${result.label}`}
        >
          ×
        </button>
      </div>

      {insights.summary ? (
        <div className="flex flex-col items-start gap-1.5">
          <p className="text-sm text-ink">{insights.summary}</p>
          <button
            type="button"
            disabled={summaryAdded}
            onClick={() => onSetAbout(((about.trim() ? `${about.trim()}\n` : "") + insights.summary).slice(0, 1000))}
            className="text-sm font-semibold text-pine underline disabled:text-ink-muted disabled:no-underline"
          >
            {summaryAdded ? "Added to notes" : "Add to notes"}
          </button>
        </div>
      ) : null}

      {insights.interests.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {insights.interests.map((interest) => {
            const added = interests.includes(interest);
            return (
              <button
                key={interest}
                type="button"
                disabled={added}
                onClick={() => onAddInterests([interest])}
                className={cx(
                  "rounded-full border px-3 py-1 text-sm",
                  added
                    ? "border-pine/20 bg-pine-light text-pine"
                    : "border-dashed border-pine/40 text-pine hover:border-pine hover:bg-pine/5",
                )}
              >
                {added ? `✓ ${interest}` : `+ ${interest}`}
              </button>
            );
          })}
          {remaining.length > 1 ? (
            <button
              type="button"
              onClick={() => onAddInterests(remaining)}
              className="text-sm font-semibold text-pine underline"
            >
              Add all
            </button>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-ink-muted">Santa didn&apos;t find any interests to suggest here.</p>
      )}

      {insights.sources.length > 0 ? (
        <ul className="flex flex-col gap-1 border-t border-ink/10 pt-2 text-xs text-ink-muted">
          {insights.sources.map((source, i) => (
            <li key={`${source.url}-${i}`} className="flex gap-1.5">
              <span aria-hidden className={source.readable ? "text-pine" : "text-santa-red"}>
                {source.readable ? "✓" : "✕"}
              </span>
              <span>
                <span className="font-medium text-ink">{source.site}</span>
                {source.readable ? "" : " (couldn't read)"}
                {source.note ? `: ${source.note}` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
