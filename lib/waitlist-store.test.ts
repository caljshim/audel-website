/**
 * Exercises the Vercel Blob code path of the waitlist store against an
 * in-memory mock of the Blob HTTP API (undici MockAgent, the same HTTP client
 * @vercel/blob uses). No network, no Vercel account: it checks the real
 * put/get/list calls our store makes — private access, fixed pathname per
 * email, merge on repeat signup, env prefix, list pagination.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { MockAgent, getGlobalDispatcher, setGlobalDispatcher, type Dispatcher } from "undici";

const STORE_ID = "mockstore123";
const BLOB_ORIGIN = `https://${STORE_ID}.private.blob.vercel-storage.com`;

type Stored = { body: string; access: string; contentType: string };
const blobs = new Map<string, Stored>();
const putHeaders: Record<string, string>[] = [];
let listCalls = 0;
let original: Dispatcher;

function header(h: unknown, name: string): string {
  const v = (h as Record<string, string | string[] | undefined>)[name];
  return Array.isArray(v) ? v[0] : (v ?? "");
}

before(async () => {
  // Node's built-in fetch/Response installs its own global dispatcher on first
  // use, which would silently replace the mock. Initialise it first.
  await new Response("init").text();
  original = getGlobalDispatcher();
  const agent = new MockAgent();
  agent.disableNetConnect();
  setGlobalDispatcher(agent);

  const api = agent.get("https://vercel.com");
  // put(): PUT /api/blob/?pathname=...
  api
    .intercept({ path: (p) => p.startsWith("/api/blob/?"), method: "PUT" })
    .reply<object>((opts) => {
      const pathname = new URL(opts.path, "https://x").searchParams.get("pathname")!;
      const h = opts.headers as Record<string, string>;
      putHeaders.push(h);
      if (header(h, "authorization") !== `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`) {
        return { statusCode: 403, data: { error: { code: "forbidden", message: "bad token" } } };
      }
      if (blobs.has(pathname) && header(h, "x-allow-overwrite") !== "1") {
        return { statusCode: 400, data: { error: { code: "bad_request", message: "This blob already exists" } } };
      }
      blobs.set(pathname, {
        body: String(opts.body),
        access: header(h, "x-vercel-blob-access"),
        contentType: header(h, "x-content-type"),
      });
      const url = `${BLOB_ORIGIN}/${pathname}`;
      return {
        statusCode: 200,
        data: { url, downloadUrl: `${url}?download=1`, pathname, contentType: "application/json", contentDisposition: "inline", etag: "e" },
      };
    })
    .persist();
  // list(): GET /api/blob?prefix=...&cursor=...  (one blob per page to exercise pagination)
  api
    .intercept({ path: (p) => p.startsWith("/api/blob?"), method: "GET" })
    .reply<object>((opts) => {
      listCalls++;
      const q = new URL(opts.path, "https://x").searchParams;
      const prefix = q.get("prefix") ?? "";
      const keys = [...blobs.keys()].filter((k) => k.startsWith(prefix)).sort();
      const start = Number(q.get("cursor") ?? 0);
      const page = keys.slice(start, start + 1).map((pathname) => ({
        url: `${BLOB_ORIGIN}/${pathname}`,
        downloadUrl: `${BLOB_ORIGIN}/${pathname}?download=1`,
        pathname,
        size: blobs.get(pathname)!.body.length,
        uploadedAt: new Date().toISOString(),
        etag: "e",
      }));
      const hasMore = start + 1 < keys.length;
      return { statusCode: 200, data: { blobs: page, hasMore, cursor: hasMore ? String(start + 1) : undefined } };
    })
    .persist();
  // get(): GET https://<store>.private.blob.vercel-storage.com/<pathname>?cache=0
  agent
    .get(BLOB_ORIGIN)
    .intercept({ path: () => true, method: "GET" })
    .reply<object>((opts) => {
      if (header(opts.headers, "authorization") !== `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`) {
        return { statusCode: 403, data: "forbidden" };
      }
      const pathname = decodeURIComponent(new URL(opts.path, "https://x").pathname.slice(1));
      const b = blobs.get(pathname);
      return b
        ? { statusCode: 200, data: b.body, responseOptions: { headers: { "content-type": b.contentType } } }
        : { statusCode: 404, data: "not found" };
    })
    .persist();

  process.env.BLOB_READ_WRITE_TOKEN = `vercel_blob_rw_${STORE_ID}_secret`;
  process.env.VERCEL_ENV = "preview";
  process.env.VERCEL = "1";
  process.env.VERCEL_BLOB_RETRIES = "0";
});

after(() => setGlobalDispatcher(original));

const key = (email: string) => `waitlist/preview/${createHash("sha256").update(email).digest("hex")}.json`;

test("blob store: private write, merge on repeat signup, read back, env prefix", async () => {
  const { getWaitlistStore } = await import("./waitlist-store.ts");
  const store = getWaitlistStore();
  assert.equal(store?.kind, "blob");

  // A production record must never show up in a preview read-back.
  blobs.set("waitlist/production/abc.json", {
    body: JSON.stringify({ email: "real@user.com", connectors: [], other: null }),
    access: "private",
    contentType: "application/json",
  });

  await store!.save({ email: "ada@example.com", connectors: ["notion"], other: null });
  await store!.save({ email: "ada@example.com", connectors: ["slack", "notion"], other: "My bank" });
  await store!.save({ email: "bob@example.com", connectors: [], other: null });

  const ada = blobs.get(key("ada@example.com"));
  assert.ok(ada, "stored at waitlist/preview/<sha256(email)>.json");
  assert.equal(ada.access, "private");
  assert.equal(ada.contentType, "application/json");
  assert.deepEqual(JSON.parse(ada.body), { email: "ada@example.com", connectors: ["notion", "slack"], other: "My bank" });
  assert.deepEqual(Object.keys(JSON.parse(ada.body)).sort(), ["connectors", "email", "other"], "nothing but email + request");
  assert.ok(putHeaders.every((h) => header(h, "x-add-random-suffix") === "0"), "fixed pathname per email");

  const all = await store!.all();
  assert.equal(listCalls >= 2, true, "followed list() pagination");
  assert.deepEqual(
    all.map((e) => e.email).sort(),
    ["ada@example.com", "bob@example.com"],
    "read-back lists preview entries only",
  );
});
