import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pkceChallenge } from "@/lib/social/oauth";
import { spotifyConnector } from "@/lib/social/spotify";
import { GET as callback } from "./[provider]/callback/route";
import { GET as start } from "./[provider]/start/route";

const ORIGIN = "http://localhost:3000";
const ctx = (provider: string) => ({ params: Promise.resolve({ provider }) });

function callbackRequest(query: string, cookie?: string) {
  return new NextRequest(`${ORIGIN}/api/connect/spotify/callback?${query}`, {
    headers: cookie ? { cookie: `santa_oauth_spotify=${encodeURIComponent(cookie)}` } : {},
  });
}

beforeEach(() => vi.stubEnv("SPOTIFY_CLIENT_ID", "client-123"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/connect/[provider]/start", () => {
  it("redirects to Spotify and stores state + verifier in a scoped, httpOnly cookie", async () => {
    const res = await start(new NextRequest(`${ORIGIN}/api/connect/spotify/start`), ctx("spotify"));
    expect(res.status).toBe(307);

    const location = new URL(res.headers.get("location")!);
    expect(location.host).toBe("accounts.spotify.com");
    expect(location.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/connect/spotify/callback`);

    const cookie = res.cookies.get("santa_oauth_spotify")!;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/api/connect/spotify", maxAge: 600 });
    expect(cookie.secure).toBeFalsy(); // http in dev; https origins get Secure
    const saved = JSON.parse(cookie.value);
    expect(location.searchParams.get("state")).toBe(saved.state);
    expect(location.searchParams.get("code_challenge")).toBe(pkceChallenge(saved.verifier));
  });

  it("uses APP_URL and a Secure cookie behind an https proxy", async () => {
    vi.stubEnv("APP_URL", "https://santa.example/");
    const res = await start(new NextRequest(`${ORIGIN}/api/connect/spotify/start`), ctx("spotify"));
    expect(new URL(res.headers.get("location")!).searchParams.get("redirect_uri")).toBe(
      "https://santa.example/api/connect/spotify/callback",
    );
    expect(res.cookies.get("santa_oauth_spotify")!.secure).toBe(true);
  });

  it("refuses unknown or unconfigured providers without echoing the name", async () => {
    const res = await start(new NextRequest(`${ORIGIN}/api/connect/%3Cb%3E/start`), ctx("<b>"));
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("<b>");

    vi.stubEnv("SPOTIFY_CLIENT_ID", "");
    expect((await start(new NextRequest(`${ORIGIN}/api/connect/spotify/start`), ctx("spotify"))).status).toBe(404);
  });
});

describe("GET /api/connect/[provider]/callback", () => {
  const saved = JSON.stringify({ state: "state-1", verifier: "v".repeat(43) });

  it("rejects a missing cookie, a wrong state, or a missing code", async () => {
    for (const req of [
      callbackRequest("code=abc&state=state-1"),
      callbackRequest("code=abc&state=other", saved),
      callbackRequest("state=state-1", saved),
      callbackRequest("code=abc&state=state-1", "not json"),
    ]) {
      const res = await callback(req, ctx("spotify"));
      expect(res.status).toBe(400);
      expect(await res.text()).toContain("That sign-in expired");
      expect(res.cookies.get("santa_oauth_spotify")?.maxAge).toBe(0);
    }
  });

  it("explains a cancelled sign-in without echoing the provider's error", async () => {
    const res = await callback(callbackRequest("error=access_denied&state=state-1", saved), ctx("spotify"));
    expect(await res.text()).toContain("You didn&#39;t connect Spotify");

    const odd = await callback(callbackRequest("error=%3Cscript%3E", saved), ctx("spotify"));
    const html = await odd.text();
    expect(html).toContain("sign-in didn&#39;t finish");
    expect(html).not.toContain("<script>alert");
  });

  it("exchanges the code with the saved verifier and posts insights back", async () => {
    const insights = { interests: ["music", "jazz"], summary: "Likes jazz.", sources: [] };
    const fetchInsights = vi.spyOn(spotifyConnector, "fetchInsights").mockResolvedValue(insights);

    const res = await callback(callbackRequest("code=abc&state=state-1", saved), ctx("spotify"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fetchInsights).toHaveBeenCalledWith({
      code: "abc",
      codeVerifier: "v".repeat(43),
      redirectUri: `${ORIGIN}/api/connect/spotify/callback`,
    });
    const html = await res.text();
    expect(html).toContain('"insights":{"interests":["music","jazz"]');
    expect(html).toContain(`postMessage(data, "${ORIGIN}")`);
    expect(res.cookies.get("santa_oauth_spotify")?.maxAge).toBe(0);
  });

  it("shows connector errors but hides unexpected ones", async () => {
    const { ConnectorError } = await import("@/lib/social/oauth");
    vi.spyOn(spotifyConnector, "fetchInsights").mockRejectedValueOnce(new ConnectorError("Spotify said no."));
    let res = await callback(callbackRequest("code=abc&state=state-1", saved), ctx("spotify"));
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("Spotify said no.");

    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(spotifyConnector, "fetchInsights").mockRejectedValueOnce(new Error("secret internals"));
    res = await callback(callbackRequest("code=abc&state=state-1", saved), ctx("spotify"));
    const html = await res.text();
    expect(html).not.toContain("secret internals");
    expect(html).toContain("Couldn&#39;t connect Spotify");
  });
});
