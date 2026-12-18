import { z } from "zod";
import { SocialInsightsSchema, type SocialInsights } from "./insights";

/**
 * Connecting an account happens in a popup so the wizard keeps its state.
 * The OAuth callback renders a tiny page that posts the result back to the
 * wizard window and closes. This module is shared by both sides.
 */
export const POPUP_MESSAGE_SOURCE = "secret-santa-connect";

/**
 * Same-origin fallback for when the provider's sign-in page cuts the popup off
 * from its opener (Cross-Origin-Opener-Policy), leaving window.opener null.
 */
export const POPUP_CHANNEL = "secret-santa-connect";

export type PopupResult =
  | { ok: true; provider: string; insights: SocialInsights }
  | { ok: false; provider: string; error: string };

/** Validates what the wizard receives from the popup. */
export const PopupMessageSchema = z.discriminatedUnion("ok", [
  z.object({
    source: z.literal(POPUP_MESSAGE_SOURCE),
    ok: z.literal(true),
    provider: z.string().max(40),
    insights: SocialInsightsSchema,
  }),
  z.object({
    source: z.literal(POPUP_MESSAGE_SOURCE),
    ok: z.literal(false),
    provider: z.string().max(40),
    error: z.string().max(300),
  }),
]);

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** JSON that is safe to inline in a <script> tag (no "</script>" breakout). */
const scriptJson = (value: unknown) =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

export function popupResultPage(result: PopupResult, origin: string): string {
  const text = result.ok ? "Connected! You can close this window." : result.error;
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Secret Santa</title></head>
<body style="font-family:system-ui,sans-serif;padding:2rem;color:#1f2a24;background:#fbf7f0">
<p>${escapeHtml(text)}</p>
<script>
(function () {
  var data = ${scriptJson({ source: POPUP_MESSAGE_SOURCE, ...result })};
  try {
    if (window.opener) window.opener.postMessage(data, ${scriptJson(origin)});
  } catch (e) {}
  try {
    var channel = new BroadcastChannel(${scriptJson(POPUP_CHANNEL)});
    channel.postMessage(data);
    channel.close();
  } catch (e) {}
  setTimeout(function () { window.close(); }, 300);
})();
</script>
</body>
</html>`;
}
