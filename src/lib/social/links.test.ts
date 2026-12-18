import { describe, expect, it } from "vitest";
import { MAX_LINKS, normalizeLinks, siteFor } from "./links";

describe("siteFor", () => {
  it("matches supported domains and their subdomains", () => {
    expect(siteFor("instagram.com")).toBe("Instagram");
    expect(siteFor("www.instagram.com")).toBe("Instagram");
    expect(siteFor("old.reddit.com")).toBe("Reddit");
    expect(siteFor("someone.substack.com")).toBe("Substack");
    expect(siteFor("TWITTER.COM.")).toBe("X");
  });

  it("rejects lookalike and unsupported domains", () => {
    expect(siteFor("notinstagram.com")).toBeUndefined();
    expect(siteFor("instagram.com.evil.test")).toBeUndefined();
    expect(siteFor("example.com")).toBeUndefined();
  });
});

describe("normalizeLinks", () => {
  it("accepts bare links, newlines, commas, and trailing punctuation", () => {
    const { links, errors } = normalizeLinks(
      "instagram.com/alex\nhttps://letterboxd.com/alex/, http://www.goodreads.com/alex.",
    );
    expect(errors).toEqual([]);
    expect(links).toEqual([
      { url: "https://instagram.com/alex", site: "Instagram" },
      { url: "https://letterboxd.com/alex/", site: "Letterboxd" },
      { url: "https://www.goodreads.com/alex", site: "Goodreads" },
    ]);
  });

  it("upgrades to https, drops the fragment, and de-duplicates", () => {
    const { links } = normalizeLinks(["http://bsky.app/profile/alex#top", "https://bsky.app/profile/alex"]);
    expect(links).toEqual([{ url: "https://bsky.app/profile/alex", site: "Bluesky" }]);
  });

  it("rejects unsupported sites, odd schemes, credentials, and ports", () => {
    for (const bad of [
      "https://example.com/alex",
      "javascript:alert(1)",
      "ftp://instagram.com/alex",
      "https://user:pw@instagram.com/alex",
      "https://instagram.com:8443/alex",
      "file:///etc/passwd",
    ]) {
      const { links, errors } = normalizeLinks(bad);
      expect(links, bad).toEqual([]);
      expect(errors.length, bad).toBeGreaterThan(0);
    }
  });

  it(`caps at ${MAX_LINKS} links and says so`, () => {
    const many = Array.from({ length: MAX_LINKS + 2 }, (_, i) => `reddit.com/u/person${i}`).join(" ");
    const { links, errors } = normalizeLinks(many);
    expect(links).toHaveLength(MAX_LINKS);
    expect(errors).toEqual([`Share up to ${MAX_LINKS} links at a time.`]);
  });

  it("asks for a link when given nothing", () => {
    expect(normalizeLinks("  \n ").errors).toEqual(["Paste at least one profile link."]);
  });

  it("rejects very long links", () => {
    const { errors } = normalizeLinks(`https://reddit.com/${"a".repeat(400)}`);
    expect(errors).toEqual(["That link is too long."]);
  });
});
