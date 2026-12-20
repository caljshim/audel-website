/**
 * Waitlist submission rules. Pure functions (no I/O), so they are easy to test
 * with `node --test` and shared by the API route and any client.
 *
 * What we keep: the email, plus the connector(s) the visitor asked for
 * (catalog slugs and/or a short free-text "other"). Nothing else: no IP, no
 * name, no user agent.
 */

export const EMAIL_MAX_LENGTH = 254;
export const OTHER_MAX_LENGTH = 80;
export const MAX_CONNECTORS = 20;
/** Bots submit instantly; humans take longer than this to type an email. */
export const MIN_FILL_MS = 1500;
/** A form rendered more than a day ago is stale; treat its timestamp as unknown. */
export const MAX_FILL_MS = 24 * 60 * 60 * 1000;

/** Short, readable privacy note shown under every waitlist form. */
export const PRIVACY_NOTE =
  "We keep only your email and any connector you request, to email you at launch and decide what to build next. Nothing else is stored, and it is never sold.";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

export type WaitlistEntry = {
  email: string;
  /** Requested connector slugs, de-duplicated, in the order given. */
  connectors: string[];
  /** Free-text connector request, trimmed and capped. Null if empty. */
  other: string | null;
};

export type ParseResult =
  | { ok: true; entry: WaitlistEntry }
  /** Honeypot filled or submitted too fast: pretend success, store nothing. */
  | { ok: false; spam: true; reason: "honeypot" | "too_fast" }
  | { ok: false; spam: false; error: string };

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length === 0 || email.length > EMAIL_MAX_LENGTH) return null;
  return EMAIL.test(email) ? email : null;
}

export function normalizeOther(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  // Strip control characters, collapse whitespace, cap length.
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, OTHER_MAX_LENGTH)
    .trim();
  return cleaned === "" ? null : cleaned;
}

export function normalizeConnectors(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const slug = item.trim().toLowerCase();
    if (SLUG.test(slug) && !out.includes(slug)) out.push(slug);
    if (out.length >= MAX_CONNECTORS) break;
  }
  return out;
}

/**
 * Parse a POST body. Accepted shape (JSON or form fields):
 *
 *   {
 *     email: string,                       // required
 *     request?: { connectors?: string[], other?: string | null },
 *     connector?: string,                  // shorthand: one free-text request
 *     website?: string,                    // honeypot: must be empty
 *     t?: number                           // Date.now() when the form rendered
 *   }
 */
export function parseSubmission(body: unknown, now: number = Date.now()): ParseResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, spam: false, error: "Send a JSON object with an email." };
  }
  const b = body as Record<string, unknown>;

  // Honeypot: a field hidden from people. Anything in it means a bot.
  if (typeof b.website === "string" && b.website.trim() !== "") {
    return { ok: false, spam: true, reason: "honeypot" };
  }

  // Timing: only enforced when the client sent a plausible render timestamp.
  const t = typeof b.t === "string" ? Number(b.t) : b.t;
  if (typeof t === "number" && Number.isFinite(t)) {
    const elapsed = now - t;
    if (elapsed >= 0 && elapsed < MIN_FILL_MS) {
      return { ok: false, spam: true, reason: "too_fast" };
    }
  }

  const email = normalizeEmail(b.email);
  if (!email) return { ok: false, spam: false, error: "Enter a valid email address." };

  const request =
    b.request && typeof b.request === "object" && !Array.isArray(b.request)
      ? (b.request as Record<string, unknown>)
      : {};
  const connectors = normalizeConnectors(request.connectors);
  const other = normalizeOther(request.other ?? b.connector);

  return { ok: true, entry: { email, connectors, other } };
}

/** Combine a repeat signup with what is already stored for that email. */
export function mergeEntries(prev: WaitlistEntry | null, next: WaitlistEntry): WaitlistEntry {
  if (!prev) return next;
  const connectors = [...prev.connectors];
  for (const c of next.connectors) {
    if (!connectors.includes(c) && connectors.length < MAX_CONNECTORS) connectors.push(c);
  }
  return { email: next.email, connectors, other: next.other ?? prev.other };
}

/**
 * Fixed-window rate limiter keyed by an opaque string (a hashed IP). Lives in
 * memory, so on Vercel it limits per function instance: a speed bump on top of
 * the honeypot, not a hard global cap.
 */
export class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;

  constructor(limit: number, windowMs: number, maxKeys = 10_000) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
  }

  /** Returns true if the request is allowed, false if over the limit. */
  check(key: string, now: number = Date.now()): boolean {
    const hit = this.hits.get(key);
    if (!hit || hit.resetAt <= now) {
      if (this.hits.size >= this.maxKeys) this.sweep(now);
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    hit.count += 1;
    return hit.count <= this.limit;
  }

  private sweep(now: number) {
    for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
    // Still full of live keys: drop the oldest to bound memory.
    while (this.hits.size >= this.maxKeys) {
      const first = this.hits.keys().next().value;
      if (first === undefined) break;
      this.hits.delete(first);
    }
  }
}
