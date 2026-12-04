import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONNECTORS,
  NOT_BUILT_LIMITS,
  OTHER_MAX_LENGTH,
  STATUS_LABEL,
  buildConnectorRequest,
  connectorsByStatus,
  requestCount,
} from "./connectors.ts";

test("matches the connectors signal: 6 live, 5 not built", () => {
  assert.deepEqual(
    connectorsByStatus("live").map((c) => c.slug),
    ["plaid", "tastytrade", "apple-health", "open-food-facts", "fatsecret", "mcp"],
  );
  assert.deepEqual(
    connectorsByStatus("not_built").map((c) => c.slug),
    ["google-health-connect", "strava", "garmin", "oura", "whoop"],
  );
});

test("every connector has exactly one known status and a unique slug", () => {
  const slugs = CONNECTORS.map((c) => c.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const c of CONNECTORS) assert.ok(c.status in STATUS_LABEL, c.slug);
  assert.equal(STATUS_LABEL.live, "Live");
  assert.equal(STATUS_LABEL.not_built, "Not built");
});

test("money connectors state they are read-only", () => {
  for (const slug of ["plaid", "tastytrade"]) {
    const c = CONNECTORS.find((x) => x.slug === slug);
    assert.match(c?.limit ?? "", /read-only/i, slug);
  }
});

test("limits copy says unbuilt connectors have no date", () => {
  assert.match(NOT_BUILT_LIMITS, /no date/i);
});

test("request keeps only not-built slugs, in catalog order, de-duplicated", () => {
  const req = buildConnectorRequest(["oura", "plaid", "strava", "oura", "nope"], "");
  assert.deepEqual(req, { connectors: ["strava", "oura"], other: null });
  assert.equal(requestCount(req), 2);
});

test("other text is trimmed, collapsed and capped", () => {
  const req = buildConnectorRequest([], "  Withings \n  scale  ");
  assert.equal(req.other, "Withings scale");
  assert.equal(requestCount(req), 1);
  const long = buildConnectorRequest([], "x".repeat(200));
  assert.equal(long.other?.length, OTHER_MAX_LENGTH);
  assert.equal(buildConnectorRequest([], "   ").other, null);
});
