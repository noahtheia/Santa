import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { analyzeSocialLinks, SocialAnalysisError, toInsights } from "./analyze";
import { cleanInterests, cleanText } from "./insights";
import { SUPPORTED_SITES, type SocialLink } from "./links";

const LINKS: SocialLink[] = [
  { url: "https://instagram.com/alex", site: "Instagram" },
  { url: "https://letterboxd.com/alex/", site: "Letterboxd" },
];

const parsed = {
  interests: ["Film Photography", "cozy mysteries", "cozy mysteries", "<b>x</b>", "a".repeat(60)],
  summary: "  Shoots   film and\nlogs a lot of horror movies.  ",
  sources: [
    { url: "https://letterboxd.com/alex", readable: true, note: "Lots of horror reviews" },
    { url: "https://instagram.com/alex/", readable: false, note: "Profile is private" },
  ],
};

/** A fake client whose parse() returns the given responses in order. */
function fakeClient(...responses: object[]) {
  const parse = vi.fn();
  for (const r of responses) parse.mockResolvedValueOnce(r);
  return { client: { beta: { messages: { parse } } } as unknown as Anthropic, parse };
}

describe("cleanInterests / cleanText", () => {
  it("lowercases, trims, de-duplicates, and drops junk", () => {
    expect(cleanInterests([" Trail Running ", "trail running", "", "!!!", "<b>x</b>", "d&d", "sci-fi."])).toEqual([
      "trail running",
      "d&d",
      "sci-fi",
    ]);
  });

  it("respects the max", () => {
    expect(cleanInterests(["a", "b", "c"], 2)).toEqual(["a", "b"]);
  });

  it("collapses whitespace, strips control characters, and caps length", () => {
    expect(cleanText("a\u0000b\u200b  c\n\nd", 100)).toBe("a b c d");
    expect(cleanText("abcdef", 3)).toBe("abc");
  });
});

describe("toInsights", () => {
  it("reports exactly the links it was given, matched loosely by URL", () => {
    const out = toInsights(parsed, LINKS);
    expect(out.interests).toEqual(["film photography", "cozy mysteries"]);
    expect(out.summary).toBe("Shoots film and logs a lot of horror movies.");
    expect(out.sources).toEqual([
      { site: "Instagram", url: LINKS[0].url, readable: false, note: "Profile is private" },
      { site: "Letterboxd", url: LINKS[1].url, readable: true, note: "Lots of horror reviews" },
    ]);
  });

  it("marks links the model skipped, and ignores links it made up", () => {
    const out = toInsights(
      { interests: [], summary: "", sources: [{ url: "https://evil.test", readable: true, note: "hi" }] },
      LINKS,
    );
    expect(out.sources.map((s) => [s.url, s.readable])).toEqual([
      [LINKS[0].url, false],
      [LINKS[1].url, false],
    ]);
  });
});

describe("analyzeSocialLinks", () => {
  it("sends a locked-down web fetch request and returns cleaned insights", async () => {
    const { client, parse } = fakeClient({ stop_reason: "end_turn", parsed_output: parsed, content: [] });
    const out = await analyzeSocialLinks(LINKS, client);

    expect(out.interests).toEqual(["film photography", "cozy mysteries"]);
    const request = parse.mock.calls[0][0];
    expect(request.betas).toContain("server-side-fallback-2026-07-01");
    expect(request.fallbacks).toBe("default");
    expect(request.output_config.effort).toBe("medium");
    expect(request.tools).toEqual([
      expect.objectContaining({
        type: "web_fetch_20260318",
        name: "web_fetch",
        allowed_domains: SUPPORTED_SITES.map((s) => s.domain),
        max_uses: 4,
        citations: { enabled: false },
      }),
    ]);
    expect(request.messages[0].content).toContain("https://instagram.com/alex (Instagram)");
    expect(request).not.toHaveProperty("container");
  });

  it("resumes a paused turn, keeping the container", async () => {
    const pausedContent = [{ type: "text", text: "Reading…" }];
    const { client, parse } = fakeClient(
      { stop_reason: "pause_turn", content: pausedContent, container: { id: "container_1" } },
      { stop_reason: "end_turn", parsed_output: parsed, content: [], container: { id: "container_1" } },
    );
    await analyzeSocialLinks(LINKS, client);

    expect(parse).toHaveBeenCalledTimes(2);
    const second = parse.mock.calls[1][0];
    expect(second.container).toBe("container_1");
    expect(second.messages).toHaveLength(2);
    expect(second.messages[1]).toEqual({ role: "assistant", content: pausedContent });
  });

  it("gives up after too many pauses", async () => {
    const paused = { stop_reason: "pause_turn", content: [] };
    const { client, parse } = fakeClient(paused, paused, paused, paused, paused);
    await expect(analyzeSocialLinks(LINKS, client)).rejects.toThrow(SocialAnalysisError);
    expect(parse).toHaveBeenCalledTimes(4);
  });

  it("turns a refusal or an unparsed answer into a friendly error", async () => {
    for (const response of [
      { stop_reason: "refusal", content: [] },
      { stop_reason: "max_tokens", parsed_output: null, content: [] },
    ]) {
      const { client } = fakeClient(response);
      await expect(analyzeSocialLinks(LINKS, client)).rejects.toThrow(SocialAnalysisError);
    }
  });

  it("lets API errors through for the route to log", async () => {
    const parse = vi.fn().mockRejectedValue(new Error("boom"));
    const client = { beta: { messages: { parse } } } as unknown as Anthropic;
    await expect(analyzeSocialLinks(LINKS, client)).rejects.toThrow("boom");
  });
});
