/**
 * Social connectors turn an account someone connects (via OAuth) into
 * interests for the gift picker. None are live yet: each needs its own
 * developer app, OAuth callback route, and in most cases platform review.
 *
 * Important: OAuth only lets someone connect *their own* account. To use the
 * recipient's accounts, the recipient has to connect them (e.g. via an invite link).
 */
export interface SocialConnector {
  id: string;
  name: string;
  /** What interest signal the connector would read. */
  signal: string;
  status: "planned" | "live";
}

export const SOCIAL_CONNECTORS: SocialConnector[] = [
  { id: "spotify", name: "Spotify", signal: "Top artists and genres", status: "planned" },
  { id: "pinterest", name: "Pinterest", signal: "Boards and saved pins", status: "planned" },
  { id: "reddit", name: "Reddit", signal: "Communities they follow", status: "planned" },
  { id: "goodreads-import", name: "Reading list", signal: "Books they've read or want", status: "planned" },
];
