import assert from "node:assert/strict";
import { test } from "node:test";
import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server.js";
import nextConfig from "../next.config.ts";

test("the retired index permanently redirects to the homepage with its query", async () => {
  const response = await unstable_getResponseFromNextConfig({
    url: "https://www.audel.ai/index?source=bookmark",
    nextConfig,
  });

  assert.equal(response.status, 308);
  assert.equal(response.headers.get("location"), "https://www.audel.ai/?source=bookmark");
});

test("the homepage still rewrites to the current static page", async () => {
  const response = await unstable_getResponseFromNextConfig({
    url: "https://www.audel.ai/",
    nextConfig,
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-middleware-rewrite"), "https://www.audel.ai/home.html");
});
