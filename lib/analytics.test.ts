import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const read = (name: string) => readFileSync(new URL(`../public/${name}`, import.meta.url), "utf8");

type Event = { type: string; url: string };

function beforeSend(): (event: Event) => Event | null {
  const window: { va?: unknown; vaq?: unknown[][] } = {};
  vm.runInNewContext(read("analytics.js"), { window, URL });
  const [name, handler] = Array.from(window.vaq![0]);
  assert.equal(name, "beforeSend");
  return handler as (event: Event) => Event | null;
}

test("a public page is reported without its query string or fragment", () => {
  const sent = beforeSend()({ type: "pageview", url: "https://www.audel.ai/terms?token=abc#s2" });
  assert.equal(sent?.url, "https://www.audel.ai/terms");
  const home = beforeSend()({ type: "pageview", url: "https://www.audel.ai/home.html?goal=1" });
  assert.equal(home?.url, "https://www.audel.ai/");
});

test("app flow pages and unknown paths are never reported", () => {
  const send = beforeSend();
  for (const path of ["/plaid", "/plaid/oauth", "/billing/success", "/billing/return", "/theme", "/constructor"]) {
    assert.equal(send({ type: "pageview", url: `https://www.audel.ai${path}` }), null, path);
  }
});

test("only the public pages load the tracker", () => {
  const tracked = readdirSync(new URL("../public/", import.meta.url))
    .filter((name) => name.endsWith(".html") && read(name).includes("/_vercel/insights/script.js"))
    .sort();
  assert.deepEqual(tracked, [
    "home.html",
    "privacy-health.html",
    "privacy.html",
    "support.html",
    "terms-arbitration.html",
    "terms.html",
  ]);
  for (const name of tracked) {
    const html = read(name);
    assert.ok(html.indexOf("/analytics.js") > -1, name);
    assert.ok(html.indexOf("/analytics.js") < html.indexOf("/_vercel/insights/script.js"), name);
  }
});
