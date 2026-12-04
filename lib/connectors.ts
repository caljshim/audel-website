/**
 * Connector catalog shown on the website, mirrored from the product team's
 * connectors signal (live / not_built). Two statuses only, on purpose:
 * "live" means it works in the app today; "not_built" means there is no
 * code and no date. Keep this file in sync with the app's integrations
 * (goals-app backend/app/integrations) before shipping copy changes.
 *
 * No imports, so `node --test` can run the companion test without a bundler.
 */

export type ConnectorStatus = "live" | "not_built";

export type Connector = {
  slug: string;
  name: string;
  status: ConnectorStatus;
  /** What it covers, in plain words. */
  covers: string;
  /** The honest limit a user should know before relying on it. */
  limit?: string;
};

export const CONNECTORS: readonly Connector[] = [
  {
    slug: "plaid",
    name: "Bank accounts (Plaid)",
    status: "live",
    covers: "Balances and transactions from your banks and cards.",
    limit: "Read-only. Audel can't move money.",
  },
  {
    slug: "tastytrade",
    name: "tastytrade",
    status: "live",
    covers: "Your brokerage positions and balances.",
    limit: "Read-only. Audel can't place trades.",
  },
  {
    slug: "apple-health",
    name: "Apple Health",
    status: "live",
    covers:
      "Steps, workouts, sleep and more, including what apps like Strava, Garmin Connect, Oura and WHOOP write to Health.",
    limit: "Only what each app chooses to share with Apple Health.",
  },
  {
    slug: "open-food-facts",
    name: "Open Food Facts",
    status: "live",
    covers: "Barcode lookups for calories and macros.",
  },
  {
    slug: "fatsecret",
    name: "FatSecret",
    status: "live",
    covers: "Food search for logging meals.",
  },
  {
    slug: "mcp",
    name: "Custom data sources (MCP)",
    status: "live",
    covers: "Bring a data source of your own for a goal.",
    limit: "Read-only, and we review each one before it turns on.",
  },
  {
    slug: "google-health-connect",
    name: "Google Health Connect / Fit",
    status: "not_built",
    covers: "Health and activity data from Android.",
  },
  {
    slug: "strava",
    name: "Strava (direct)",
    status: "not_built",
    covers: "A direct Strava link, without going through Apple Health.",
  },
  {
    slug: "garmin",
    name: "Garmin (direct)",
    status: "not_built",
    covers: "A direct Garmin Connect link, without going through Apple Health.",
  },
  {
    slug: "oura",
    name: "Oura (direct)",
    status: "not_built",
    covers: "A direct Oura link, including data Oura doesn't share with Health.",
  },
  {
    slug: "whoop",
    name: "WHOOP (direct)",
    status: "not_built",
    covers: "A direct WHOOP link, including data WHOOP doesn't share with Health.",
  },
];

export const STATUS_LABEL: Record<ConnectorStatus, string> = {
  live: "Live",
  not_built: "Not built",
};

/** Plain limits copy. Unbuilt connectors have no date; say so. */
export const NOT_BUILT_LIMITS =
  "Not built means not built: there is no date for any of these. A request tells us what to build first. It isn't a promise.";

export const OTHER_MAX_LENGTH = 80;

export function connectorsByStatus(
  status: ConnectorStatus,
  list: readonly Connector[] = CONNECTORS,
): Connector[] {
  return list.filter((c) => c.status === status);
}

/** Only unbuilt connectors can be requested; anything else is dropped. */
export function requestableSlugs(list: readonly Connector[] = CONNECTORS): Set<string> {
  return new Set(connectorsByStatus("not_built", list).map((c) => c.slug));
}

export type ConnectorRequest = {
  /** Requested not-built connector slugs, in catalog order, de-duplicated. */
  connectors: string[];
  /** Free-text "other", trimmed, whitespace-collapsed, capped. Null if empty. */
  other: string | null;
};

/**
 * Normalize what the visitor ticked into the shape the waitlist storage
 * build should persist alongside the email. Pure, so it is easy to test.
 */
export function buildConnectorRequest(
  selected: Iterable<string>,
  other: string,
  list: readonly Connector[] = CONNECTORS,
): ConnectorRequest {
  const allowed = requestableSlugs(list);
  const picked = new Set([...selected].filter((s) => allowed.has(s)));
  const connectors = list.filter((c) => picked.has(c.slug)).map((c) => c.slug);
  const cleaned = other.replace(/\s+/g, " ").trim().slice(0, OTHER_MAX_LENGTH);
  return { connectors, other: cleaned === "" ? null : cleaned };
}

export function requestCount(req: ConnectorRequest): number {
  return req.connectors.length + (req.other ? 1 : 0);
}
