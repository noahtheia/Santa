import { z } from "zod";
import { cleanInterests } from "./insights";
import { ConnectorError, type OAuthConnector } from "./oauth";

/**
 * Spotify, via the Authorization Code flow with PKCE (no client secret needed).
 * Reads top artists (scope user-top-read) and turns genres and artists into
 * interests. Requires SPOTIFY_CLIENT_ID and a redirect URI registered in the
 * Spotify developer dashboard: <APP_URL>/api/connect/spotify/callback
 */

const AUTHORIZE_URL = "https://accounts.spotify.com/authorize";
const TOKEN_URL = "https://accounts.spotify.com/api/token";
const TOP_ARTISTS_URL = "https://api.spotify.com/v1/me/top/artists?limit=20&time_range=medium_term";

const TokenSchema = z.object({ access_token: z.string().min(1) });
const TopArtistsSchema = z.object({
  items: z.array(z.object({ name: z.string(), genres: z.array(z.string()).optional() })),
});
type Artist = z.infer<typeof TopArtistsSchema>["items"][number];

const list = (items: string[]) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export function spotifyInsights(artists: Artist[]) {
  const genreCounts = new Map<string, number>();
  for (const artist of artists) {
    for (const genre of artist.genres ?? []) {
      genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
    }
  }
  const genres = [...genreCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([genre]) => genre);
  const topArtists = artists.slice(0, 3).map((a) => a.name);

  const summary =
    artists.length === 0
      ? ""
      : [
          genres.length ? `Listens to a lot of ${list(genres.slice(0, 3))}.` : "",
          `Top artists lately: ${list(topArtists)}.`,
        ]
          .filter(Boolean)
          .join(" ");

  return {
    interests: artists.length ? cleanInterests(["music", ...genres, ...topArtists], 10) : [],
    summary,
    sources: [
      {
        site: "Spotify",
        url: "",
        readable: artists.length > 0,
        note: artists.length
          ? `Top ${artists.length} artists from the last few months`
          : "Not enough listening history yet",
      },
    ],
  };
}

export const spotifyConnector: OAuthConnector = {
  id: "spotify",
  name: "Spotify",
  signal: "Top artists and genres",
  configured: () => Boolean(process.env.SPOTIFY_CLIENT_ID),

  authorizeUrl({ state, codeChallenge, redirectUri }) {
    const url = new URL(AUTHORIZE_URL);
    url.search = new URLSearchParams({
      client_id: process.env.SPOTIFY_CLIENT_ID ?? "",
      response_type: "code",
      redirect_uri: redirectUri,
      scope: "user-top-read",
      state,
      code_challenge_method: "S256",
      code_challenge: codeChallenge,
    }).toString();
    return url.toString();
  },

  async fetchInsights({ code, codeVerifier, redirectUri }, fetchImpl = fetch) {
    const tokenRes = await fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: process.env.SPOTIFY_CLIENT_ID ?? "",
        code_verifier: codeVerifier,
      }),
    });
    if (!tokenRes.ok) throw new ConnectorError("Spotify didn't accept the sign-in. Please try again.");
    const token = TokenSchema.safeParse(await tokenRes.json());
    if (!token.success) throw new ConnectorError("Spotify sent an unexpected response. Please try again.");

    // The token is used once, here, and never stored.
    const topRes = await fetchImpl(TOP_ARTISTS_URL, {
      headers: { Authorization: `Bearer ${token.data.access_token}` },
    });
    if (topRes.status === 403) {
      // Spotify apps in development mode only work for users added in the dashboard.
      throw new ConnectorError("This site's Spotify app isn't open to your account yet. Ask the site owner to add you.");
    }
    if (!topRes.ok) throw new ConnectorError("Couldn't read top artists from Spotify.");
    const top = TopArtistsSchema.safeParse(await topRes.json());
    if (!top.success) throw new ConnectorError("Spotify sent an unexpected response. Please try again.");

    return spotifyInsights(top.data.items);
  },
};
