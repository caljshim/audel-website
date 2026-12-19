/**
 * The connector list shown on the homepage. Plain data, so a test can check
 * every requestable slug is accepted by the waitlist API.
 */

export type LiveConnector = { name: string; feeds: string; limit?: string };
export type RequestableConnector = { slug: string; name: string; feeds: string };

export const LIVE_CONNECTORS: LiveConnector[] = [
  {
    name: "Bank accounts (Plaid)",
    feeds: "Balances and transactions from your banks and cards.",
    limit: "Read-only. Audel can’t move money.",
  },
  {
    name: "tastytrade",
    feeds: "Your brokerage positions and balances.",
    limit: "Read-only. Audel can’t place trades.",
  },
  {
    name: "Apple Health",
    feeds:
      "Steps, workouts, sleep and more, including what apps like Strava, Garmin Connect, Oura and WHOOP write to Health.",
    limit:
      "Only what each app chooses to share with Apple Health. Read-only: Audel never writes back.",
  },
  { name: "Open Food Facts", feeds: "Barcode lookups for calories and macros." },
  { name: "FatSecret", feeds: "Food search for logging meals." },
  {
    name: "Custom data sources (MCP)",
    feeds: "Bring a data source of your own for a goal.",
    limit: "Read-only, and we review each one before it turns on.",
  },
];

export const REQUESTABLE_CONNECTORS: RequestableConnector[] = [
  {
    slug: "google-health-connect",
    name: "Google Health Connect / Fit",
    feeds: "Health and activity data from Android.",
  },
  {
    slug: "strava",
    name: "Strava (direct)",
    feeds: "A direct Strava link, without going through Apple Health.",
  },
  {
    slug: "garmin",
    name: "Garmin (direct)",
    feeds: "A direct Garmin Connect link, without going through Apple Health.",
  },
  {
    slug: "oura",
    name: "Oura (direct)",
    feeds: "A direct Oura link, including data Oura doesn’t share with Health.",
  },
  {
    slug: "whoop",
    name: "WHOOP (direct)",
    feeds: "A direct WHOOP link, including data WHOOP doesn’t share with Health.",
  },
];
