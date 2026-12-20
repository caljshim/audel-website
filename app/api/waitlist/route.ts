import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { RateLimiter, parseSubmission } from "@/lib/waitlist";
import { getWaitlistStore } from "@/lib/waitlist-store";

/**
 * POST /api/waitlist  — join the waitlist (email + optional connector request).
 * GET  /api/waitlist  — admin read-back; needs `Authorization: Bearer
 *                       $WAITLIST_ADMIN_TOKEN`. Returns 404 if that env var is unset.
 *
 * Spam guard: hidden honeypot field, minimum fill time, same-origin check,
 * body size cap, and a per-instance rate limit on a salted IP hash (the IP is
 * never stored).
 */

const MAX_BODY_BYTES = 4 * 1024;
const limiter = new RateLimiter(5, 10 * 60 * 1000);
/** Per-instance salt so the in-memory limiter never holds raw IPs. */
const SALT = randomBytes(16);
const isProd = process.env.VERCEL_ENV === "production";

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

function clientKey(req: NextRequest): string {
  const ip =
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  return createHash("sha256").update(SALT).update(ip).digest("base64url");
}

function crossOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false; // non-browser clients (curl) send none
  try {
    return new URL(origin).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return true;
  }
}

async function readBody(req: NextRequest): Promise<unknown | "too_large" | "bad"> {
  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return "too_large";
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/x-www-form-urlencoded")) {
    const form = new URLSearchParams(text);
    return {
      email: form.get("email"),
      connector: form.get("connector"),
      website: form.get("website"),
      t: form.get("t"),
      request: { connectors: form.getAll("connectors"), other: form.get("other") },
    };
  }
  try {
    return JSON.parse(text);
  } catch {
    return "bad";
  }
}

export async function POST(req: NextRequest) {
  if (crossOrigin(req)) return json({ ok: false, error: "Cross-origin requests are not allowed." }, 403);

  if (!limiter.check(clientKey(req))) {
    return json(
      { ok: false, error: "Too many attempts. Try again in a few minutes." },
      429,
      { "Retry-After": "600" },
    );
  }

  const body = await readBody(req);
  if (body === "too_large") return json({ ok: false, error: "Request too large." }, 413);
  if (body === "bad") return json({ ok: false, error: "Send JSON or form data." }, 400);

  const parsed = parseSubmission(body);
  if (!parsed.ok && parsed.spam) {
    // Look like success so bots learn nothing; outside production, say why for testing.
    return json({ ok: true }, 200, isProd ? {} : { "X-Waitlist-Ignored": parsed.reason });
  }
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);

  const store = getWaitlistStore();
  if (!store) {
    console.error("waitlist: no Blob store connected (BLOB_READ_WRITE_TOKEN / BLOB_STORE_ID unset)");
    return json({ ok: false, error: "The waitlist is not accepting signups right now." }, 503);
  }

  try {
    await store.save(parsed.entry);
  } catch (err) {
    console.error("waitlist: save failed", err instanceof Error ? err.message : err);
    return json({ ok: false, error: "Could not save your signup. Please try again." }, 500);
  }
  return json({ ok: true });
}

function authorized(req: NextRequest, token: string): boolean {
  const header = req.headers.get("authorization") ?? "";
  const given = Buffer.from(header.replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(token);
  return given.length === want.length && timingSafeEqual(given, want);
}

export async function GET(req: NextRequest) {
  const token = process.env.WAITLIST_ADMIN_TOKEN;
  if (!token) return new Response("Not found", { status: 404 });
  if (!authorized(req, token)) return json({ ok: false, error: "Unauthorized" }, 401);

  const store = getWaitlistStore();
  if (!store) return json({ ok: false, error: "No Blob store connected." }, 503);
  const entries = await store.all();
  return json({ ok: true, store: store.kind, env: process.env.VERCEL_ENV ?? "development", count: entries.length, entries });
}
