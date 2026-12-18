import { createHash } from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "../rate-limit";
import { listConnectors } from "./connectors";
import { ConnectorError, pkceChallenge, randomToken } from "./oauth";
import { POPUP_MESSAGE_SOURCE, PopupMessageSchema, popupResultPage } from "./popup";
import { spotifyConnector, spotifyInsights } from "./spotify";

describe("PKCE helpers", () => {
  it("makes long, unguessable, URL-safe tokens", () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });

  it("derives the S256 challenge as base64url(sha256(verifier))", () => {
    const verifier = randomToken();
    const expected = createHash("sha256").update(verifier).digest("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(pkceChallenge(verifier)).toBe(expected);
    expect(pkceChallenge(verifier)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe("createRateLimiter", () => {
  it("allows up to the limit per window, then reports when to retry", () => {
    const check = createRateLimiter({ limit: 2, windowMs: 60_000 });
    expect(check("a", 0).ok).toBe(true);
    expect(check("a", 1_000).ok).toBe(true);
    expect(check("a", 2_000)).toEqual({ ok: false, retryAfterSeconds: 58 });
    expect(check("b", 2_000).ok).toBe(true);
    expect(check("a", 60_001).ok).toBe(true);
  });
});

describe("Spotify connector", () => {
  beforeEach(() => vi.stubEnv("SPOTIFY_CLIENT_ID", "client-123"));
  afterEach(() => vi.unstubAllEnvs());

  it("is only available once a client id is set", () => {
    expect(listConnectors().find((c) => c.id === "spotify")?.available).toBe(true);
    vi.stubEnv("SPOTIFY_CLIENT_ID", "");
    expect(listConnectors().find((c) => c.id === "spotify")?.available).toBe(false);
    expect(listConnectors().filter((c) => c.id !== "spotify").every((c) => !c.available)).toBe(true);
  });

  it("builds a PKCE authorize URL with the minimum scope", () => {
    const url = new URL(
      spotifyConnector.authorizeUrl({
        state: "state-1",
        codeChallenge: "challenge-1",
        redirectUri: "https://santa.test/api/connect/spotify/callback",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://accounts.spotify.com/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "client-123",
      response_type: "code",
      redirect_uri: "https://santa.test/api/connect/spotify/callback",
      scope: "user-top-read",
      state: "state-1",
      code_challenge_method: "S256",
      code_challenge: "challenge-1",
    });
  });

  const artists = [
    { name: "Phoebe Bridgers", genres: ["indie folk", "indie pop"] },
    { name: "Big Thief", genres: ["indie folk"] },
    { name: "Khruangbin", genres: ["psychedelic soul"] },
    { name: "Nobody" },
  ];

  it("exchanges the code with the verifier, reads top artists, and returns interests", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ access_token: "token-xyz", token_type: "Bearer" }))
      .mockResolvedValueOnce(Response.json({ items: artists }));

    const out = await spotifyConnector.fetchInsights(
      { code: "code-1", codeVerifier: "verifier-1", redirectUri: "https://santa.test/cb" },
      fetchImpl as unknown as typeof fetch,
    );

    const [tokenUrl, tokenInit] = fetchImpl.mock.calls[0];
    expect(tokenUrl).toBe("https://accounts.spotify.com/api/token");
    expect(Object.fromEntries(new URLSearchParams(String(tokenInit.body)))).toEqual({
      grant_type: "authorization_code",
      code: "code-1",
      redirect_uri: "https://santa.test/cb",
      client_id: "client-123",
      code_verifier: "verifier-1",
    });
    expect(fetchImpl.mock.calls[1][1].headers).toEqual({ Authorization: "Bearer token-xyz" });

    expect(out.interests).toEqual([
      "music",
      "indie folk",
      "indie pop",
      "psychedelic soul",
      "phoebe bridgers",
      "big thief",
      "khruangbin",
    ]);
    expect(out.summary).toBe(
      "Listens to a lot of indie folk, indie pop and psychedelic soul. Top artists lately: Phoebe Bridgers, Big Thief and Khruangbin.",
    );
    expect(out.sources).toEqual([
      { site: "Spotify", url: "", readable: true, note: "Top 4 artists from the last few months" },
    ]);
  });

  it("handles an account with no listening history", () => {
    const out = spotifyInsights([]);
    expect(out.interests).toEqual([]);
    expect(out.summary).toBe("");
    expect(out.sources[0].readable).toBe(false);
  });

  it("turns Spotify failures into messages safe to show", async () => {
    const cases: Response[][] = [
      [new Response("bad", { status: 400 })],
      [Response.json({ nope: true })],
      [Response.json({ access_token: "t" }), new Response("", { status: 403 })],
      [Response.json({ access_token: "t" }), new Response("", { status: 500 })],
      [Response.json({ access_token: "t" }), Response.json({ items: "nope" })],
    ];
    for (const responses of cases) {
      const fetchImpl = vi.fn();
      for (const r of responses) fetchImpl.mockResolvedValueOnce(r);
      await expect(
        spotifyConnector.fetchInsights(
          { code: "c", codeVerifier: "v", redirectUri: "https://santa.test/cb" },
          fetchImpl as unknown as typeof fetch,
        ),
      ).rejects.toBeInstanceOf(ConnectorError);
    }
  });
});

describe("popupResultPage", () => {
  const origin = "https://santa.test";

  it("escapes error text in the HTML and in the inline script", () => {
    const html = popupResultPage(
      { ok: false, provider: "spotify", error: `</script><img src=x onerror=alert(1)>"'&` },
      origin,
    );
    expect(html).not.toContain("<img");
    expect(html).not.toContain("</script><");
    expect(html).toContain("&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;");
    expect(html).toContain("\\u003c/script>");
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });

  it("posts a message the wizard accepts, only to our origin", () => {
    const insights = { interests: ["music"], summary: "Likes music.", sources: [] };
    const html = popupResultPage({ ok: true, provider: "spotify", insights }, origin);
    expect(html).toContain(`postMessage(data, "${origin}")`);
    expect(html).toContain("BroadcastChannel");

    const json = html.match(/var data = (.*);/)![1];
    const parsed = PopupMessageSchema.safeParse(JSON.parse(json));
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({ source: POPUP_MESSAGE_SOURCE, ok: true, provider: "spotify", insights });
  });

  it("rejects messages from anything else", () => {
    expect(PopupMessageSchema.safeParse({ ok: true, provider: "spotify" }).success).toBe(false);
    expect(
      PopupMessageSchema.safeParse({ source: "other", ok: false, provider: "spotify", error: "x" }).success,
    ).toBe(false);
  });
});
