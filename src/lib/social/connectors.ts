import type { OAuthConnector } from "./oauth";
import { spotifyConnector } from "./spotify";

/** What the wizard needs to show a connect button. */
export interface ConnectorInfo {
  id: string;
  name: string;
  signal: string;
  available: boolean;
}

const LIVE: OAuthConnector[] = [spotifyConnector];

/** Not built yet; each needs a developer app and, usually, platform review. */
const PLANNED: Omit<ConnectorInfo, "available">[] = [
  { id: "pinterest", name: "Pinterest", signal: "Boards and saved pins" },
  { id: "reddit", name: "Reddit", signal: "Communities they follow" },
  { id: "youtube", name: "YouTube", signal: "Channels they subscribe to" },
];

export function getConnector(id: string): OAuthConnector | undefined {
  return LIVE.find((c) => c.id === id);
}

export function listConnectors(): ConnectorInfo[] {
  return [
    ...LIVE.map((c) => ({ id: c.id, name: c.name, signal: c.signal, available: c.configured() })),
    ...PLANNED.map((c) => ({ ...c, available: false })),
  ];
}
