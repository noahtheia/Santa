import { z } from "zod";
import { claudeConfigured, logClaudeError } from "@/lib/ai";
import { clientKey, createRateLimiter } from "@/lib/rate-limit";
import { analyzeSocialLinks, SocialAnalysisError } from "@/lib/social/analyze";
import { MAX_LINKS, normalizeLinks } from "@/lib/social/links";

// Reading several pages can take a while.
export const maxDuration = 120;

// Each request spends Claude credits, so cap how often one client can ask.
const limiter = createRateLimiter({ limit: 10, windowMs: 60 * 60 * 1000 });

const BodySchema = z.object({
  links: z.array(z.string().max(500)).min(1).max(MAX_LINKS * 2),
});

export async function POST(request: Request) {
  if (!claudeConfigured()) {
    return Response.json(
      { error: "Reading social links needs the Claude API, which isn't set up yet." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Paste between 1 and 5 profile links." }, { status: 400 });
  }
  const { links, errors } = normalizeLinks(parsed.data.links);
  if (errors.length > 0) {
    return Response.json({ error: errors[0], errors }, { status: 400 });
  }

  const limit = limiter(clientKey(request));
  if (!limit.ok) {
    return Response.json(
      { error: "Santa has read a lot of links for you this hour. Try again a little later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  try {
    return Response.json(await analyzeSocialLinks(links));
  } catch (err) {
    if (err instanceof SocialAnalysisError) {
      return Response.json({ error: err.message }, { status: 422 });
    }
    logClaudeError("social", err);
    return Response.json(
      { error: "Santa couldn't read links right now. Try again in a minute." },
      { status: 502 },
    );
  }
}
