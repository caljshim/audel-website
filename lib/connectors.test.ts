import { test } from "node:test";
import assert from "node:assert/strict";
import { REQUESTABLE_CONNECTORS } from "./connectors.ts";
import { parseSubmission } from "./waitlist.ts";

test("every requestable connector slug survives the waitlist API's parser", () => {
  const slugs = REQUESTABLE_CONNECTORS.map((c) => c.slug);
  assert.equal(new Set(slugs).size, slugs.length, "slugs are unique");
  const r = parseSubmission({
    email: "test@example.com",
    request: { connectors: slugs, other: null },
  });
  assert.ok(r.ok);
  assert.deepEqual(r.entry.connectors, slugs);
});
