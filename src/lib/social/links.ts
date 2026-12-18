/**
 * Profile links people can share. Claude's web fetch is restricted to these
 * domains (subdomains included), so a pasted link can't send it anywhere else.
 */
export const SUPPORTED_SITES: { domain: string; label: string }[] = [
  { domain: "instagram.com", label: "Instagram" },
  { domain: "tiktok.com", label: "TikTok" },
  { domain: "x.com", label: "X" },
  { domain: "twitter.com", label: "X" },
  { domain: "threads.net", label: "Threads" },
  { domain: "threads.com", label: "Threads" },
  { domain: "facebook.com", label: "Facebook" },
  { domain: "bsky.app", label: "Bluesky" },
  { domain: "pinterest.com", label: "Pinterest" },
  { domain: "reddit.com", label: "Reddit" },
  { domain: "youtube.com", label: "YouTube" },
  { domain: "tumblr.com", label: "Tumblr" },
  { domain: "letterboxd.com", label: "Letterboxd" },
  { domain: "goodreads.com", label: "Goodreads" },
  { domain: "spotify.com", label: "Spotify" },
  { domain: "soundcloud.com", label: "SoundCloud" },
  { domain: "twitch.tv", label: "Twitch" },
  { domain: "steamcommunity.com", label: "Steam" },
  { domain: "strava.com", label: "Strava" },
  { domain: "etsy.com", label: "Etsy" },
  { domain: "amazon.com", label: "Amazon" },
  { domain: "linktr.ee", label: "Linktree" },
  { domain: "substack.com", label: "Substack" },
  { domain: "medium.com", label: "Medium" },
];

export const MAX_LINKS = 5;
const MAX_URL_LENGTH = 300;

export interface SocialLink {
  url: string;
  site: string;
}

export function siteFor(hostname: string): string | undefined {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return SUPPORTED_SITES.find((s) => host === s.domain || host.endsWith(`.${s.domain}`))?.label;
}

/**
 * Turn whatever the user pasted (one link per line, commas, or spaces) into
 * validated https links on supported sites. Bare "instagram.com/name" is fine.
 */
export function normalizeLinks(raw: string | string[]): { links: SocialLink[]; errors: string[] } {
  const pieces = (Array.isArray(raw) ? raw : [raw])
    .flatMap((s) => s.split(/[\s,]+/))
    .map((s) => s.trim().replace(/[)\].,;]+$/, ""))
    .filter(Boolean);

  const links: SocialLink[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  for (const piece of pieces) {
    if (piece.length > MAX_URL_LENGTH) {
      errors.push("That link is too long.");
      continue;
    }
    let url: URL;
    try {
      url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(piece) ? piece : `https://${piece}`);
    } catch {
      errors.push(`"${piece}" doesn't look like a link.`);
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      errors.push(`"${piece}" isn't a web link.`);
      continue;
    }
    const site = siteFor(url.hostname);
    if (!site || url.username || url.password || url.port) {
      errors.push(`${url.hostname} isn't a supported site yet.`);
      continue;
    }
    url.protocol = "https:";
    url.hash = "";
    const href = url.toString();
    if (seen.has(href)) continue;
    seen.add(href);
    links.push({ url: href, site });
  }

  if (links.length > MAX_LINKS) errors.push(`Share up to ${MAX_LINKS} links at a time.`);
  if (links.length === 0 && errors.length === 0) errors.push("Paste at least one profile link.");
  return { links: links.slice(0, MAX_LINKS), errors };
}
