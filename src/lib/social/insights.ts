import { z } from "zod";

/**
 * What Santa learned from someone's social media: suggested interests the user
 * can accept into the recipient profile, plus a short summary. This is all
 * that leaves the social step; raw profile content never reaches the gift picker.
 */
export const SocialInsightsSchema = z.object({
  interests: z.array(z.string().max(40)).max(12),
  summary: z.string().max(400),
  sources: z
    .array(
      z.object({
        site: z.string().max(40),
        url: z.string().max(300),
        readable: z.boolean(),
        note: z.string().max(200),
      }),
    )
    .max(10),
});
export type SocialInsights = z.infer<typeof SocialInsightsSchema>;

const INTEREST_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} '&+.\-/]*$/u;

/** Short, lowercase, de-duplicated interest tags; anything odd is dropped. */
export function cleanInterests(raw: string[], max = 10): string[] {
  const out: string[] = [];
  for (const item of raw) {
    const tag = item
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (!tag || tag.length > 40 || !INTEREST_PATTERN.test(tag) || out.includes(tag)) continue;
    out.push(tag);
    if (out.length >= max) break;
  }
  return out;
}

/** Collapse whitespace, drop control characters, and cap the length. */
export function cleanText(raw: string, max: number): string {
  return raw
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
