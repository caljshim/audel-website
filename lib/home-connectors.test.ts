import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSubmission } from "./waitlist.ts";

// public/home.html is the page served at /. Its #connectors request box must
// stay compatible with the /api/waitlist rules (docs/waitlist.md).
const html = readFileSync(new URL("../public/home.html", import.meta.url), "utf8");
const section = html.slice(html.indexOf('id="connectors"'), html.indexOf('id="day"'));

test("every request checkbox is a slug the waitlist API accepts", () => {
  const values = [...section.matchAll(/name="connector" value="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(values.length, 5);
  const res = parseSubmission({ email: "a@b.co", request: { connectors: values } });
  assert.ok(res.ok);
  assert.deepEqual(res.entry.connectors, values);
});

test("the list labels live and not-built rows and says not built has no date", () => {
  assert.equal((section.match(/cl-badge is-live">Live</g) ?? []).length, 6);
  assert.equal((section.match(/cl-badge is-off">Not built</g) ?? []).length, 5);
  assert.match(section, /there is no date for any of these/);
});

test("the form carries the honeypot, the render time and the what-we-keep note", () => {
  assert.match(section, /name="website"[^>]*tabindex="-1"/);
  assert.match(section, /We keep only your email and any connector you request/);
  assert.match(html, /fetch\("\/api\/waitlist"/);
  assert.match(html, /t: loaded/);
});
