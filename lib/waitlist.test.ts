import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MIN_FILL_MS,
  OTHER_MAX_LENGTH,
  RateLimiter,
  mergeEntries,
  normalizeConnectors,
  parseSubmission,
} from "./waitlist.ts";

const NOW = 1_000_000_000;

test("valid submission keeps only email + connector request", () => {
  const r = parseSubmission(
    {
      email: "  Ada@Example.COM ",
      request: { connectors: ["notion", "Notion", "bad slug!", 5], other: "  My   bank  " },
      name: "Ada",
      ip: "1.2.3.4",
      t: NOW - 5000,
    },
    NOW,
  );
  assert.deepEqual(r, {
    ok: true,
    entry: { email: "ada@example.com", connectors: ["notion"], other: "My bank" },
  });
});

test("connector shorthand is stored as free text", () => {
  const r = parseSubmission({ email: "a@b.co", connector: "Strava" }, NOW);
  assert.ok(r.ok);
  assert.equal(r.entry.other, "Strava");
  assert.deepEqual(r.entry.connectors, []);
});

test("free text is capped and control chars stripped", () => {
  const r = parseSubmission({ email: "a@b.co", connector: "x\u0000y" + "z".repeat(200) }, NOW);
  assert.ok(r.ok);
  assert.equal(r.entry.other!.length, OTHER_MAX_LENGTH);
  assert.ok(r.entry.other!.startsWith("x y"));
});

test("invalid email is rejected", () => {
  for (const email of ["", "nope", "a@b", 42, null, "a".repeat(250) + "@b.co"]) {
    const r = parseSubmission({ email }, NOW);
    assert.equal(r.ok, false);
    assert.ok(!r.ok && !r.spam);
  }
  assert.equal(parseSubmission(null, NOW).ok, false);
  assert.equal(parseSubmission([1], NOW).ok, false);
});

test("honeypot marks spam", () => {
  const r = parseSubmission({ email: "a@b.co", website: "http://spam" }, NOW);
  assert.deepEqual(r, { ok: false, spam: true, reason: "honeypot" });
});

test("too-fast submission marks spam; missing or stale t does not", () => {
  assert.deepEqual(parseSubmission({ email: "a@b.co", t: NOW - 100 }, NOW), {
    ok: false,
    spam: true,
    reason: "too_fast",
  });
  assert.ok(parseSubmission({ email: "a@b.co", t: NOW - MIN_FILL_MS }, NOW).ok);
  assert.ok(parseSubmission({ email: "a@b.co" }, NOW).ok);
  assert.ok(parseSubmission({ email: "a@b.co", t: String(NOW - 5000) }, NOW).ok);
  // Clock skew (t in the future) is not treated as spam.
  assert.ok(parseSubmission({ email: "a@b.co", t: NOW + 60_000 }, NOW).ok);
});

test("connector list is capped at 20", () => {
  const many = Array.from({ length: 50 }, (_, i) => `c${i}`);
  assert.equal(normalizeConnectors(many).length, 20);
});

test("repeat signup merges connectors and keeps old free text if none given", () => {
  const prev = { email: "a@b.co", connectors: ["notion"], other: "Bank" };
  assert.deepEqual(mergeEntries(prev, { email: "a@b.co", connectors: ["strava", "notion"], other: null }), {
    email: "a@b.co",
    connectors: ["notion", "strava"],
    other: "Bank",
  });
  assert.equal(mergeEntries(prev, { email: "a@b.co", connectors: [], other: "New" }).other, "New");
});

test("rate limiter allows N per window, then blocks, then resets", () => {
  const rl = new RateLimiter(3, 1000);
  assert.deepEqual([1, 2, 3, 4].map(() => rl.check("k", 0)), [true, true, true, false]);
  assert.equal(rl.check("other", 0), true);
  assert.equal(rl.check("k", 1000), true);
});

test("rate limiter memory is bounded", () => {
  const rl = new RateLimiter(1, 1000, 3);
  for (let i = 0; i < 10; i++) rl.check(`k${i}`, 0);
  // @ts-expect-error private access for the test
  assert.ok(rl.hits.size <= 3);
});
