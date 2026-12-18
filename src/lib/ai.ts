import Anthropic from "@anthropic-ai/sdk";

export const CLAUDE_MODEL = "claude-opus-5-5";

/** If a safety classifier declines, the API retries on the server's default fallback model. */
export const FALLBACK_OPTIONS: { betas: Anthropic.Beta.AnthropicBeta[]; fallbacks: "default" } = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
};

/**
 * Whether Claude credentials are configured: an API key, an auth token, or
 * GIFT_PICKER=claude (for an `ant auth login` profile, which the SDK finds itself).
 */
export function claudeConfigured(): boolean {
  return Boolean(
    process.env.ANTHROPIC_API_KEY ||
      process.env.ANTHROPIC_AUTH_TOKEN ||
      process.env.GIFT_PICKER === "claude",
  );
}

let client: Anthropic | undefined;
export function getClaude(): Anthropic {
  client ??= new Anthropic();
  return client;
}

/** Log a Claude failure with the most specific reason available. */
export function logClaudeError(context: string, err: unknown): void {
  if (err instanceof Anthropic.AuthenticationError) {
    console.warn(`[${context}] Anthropic credentials were rejected`);
  } else if (err instanceof Anthropic.RateLimitError) {
    console.warn(`[${context}] Rate limited by the Claude API`);
  } else if (err instanceof Anthropic.APIError) {
    console.warn(`[${context}] Claude API error ${err.status}: ${err.message}`);
  } else {
    console.warn(`[${context}] Claude request failed:`, err);
  }
}
