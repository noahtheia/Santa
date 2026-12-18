import { createHash, randomBytes } from "crypto";
import type { NextRequest } from "next/server";
import type { SocialInsights } from "./insights";

/**
 * An account people can connect with OAuth. Each connector turns the account
 * into suggested interests and then forgets the access token: nothing is stored.
 */
export interface OAuthConnector {
  id: string;
  name: string;
  /** What the connector reads, shown next to the Connect button. */
  signal: string;
  configured(): boolean;
  authorizeUrl(opts: { state: string; codeChallenge: string; redirectUri: string }): string;
  fetchInsights(
    opts: { code: string; codeVerifier: string; redirectUri: string },
    fetchImpl?: typeof fetch,
  ): Promise<SocialInsights>;
}

/** A failure whose message is safe to show to the user. */
export class ConnectorError extends Error {}

export const randomToken = () => randomBytes(32).toString("base64url");

/** PKCE S256 code challenge (RFC 7636). */
export const pkceChallenge = (verifier: string) =>
  createHash("sha256").update(verifier).digest("base64url");

export const oauthCookieName = (provider: string) => `santa_oauth_${provider}`;
export const oauthCookiePath = (provider: string) => `/api/connect/${provider}`;

/** The public origin of the app. Set APP_URL when running behind a proxy. */
export function appOrigin(request: NextRequest): string {
  return process.env.APP_URL?.replace(/\/+$/, "") || request.nextUrl.origin;
}

export const callbackUrl = (origin: string, provider: string) =>
  `${origin}/api/connect/${provider}/callback`;
