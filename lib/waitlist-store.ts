import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { get, list, put } from "@vercel/blob";
import { mergeEntries, type WaitlistEntry } from "./waitlist.ts";

/**
 * Waitlist storage on the site's existing Vercel project.
 *
 * - On Vercel: Vercel Blob, one private JSON object per email at
 *   `waitlist/<env>/<sha256(email)>.json`. Keying by a hash of the email makes
 *   repeat signups update one record instead of piling up. `<env>` is
 *   VERCEL_ENV, so preview test data never mixes with production signups.
 *   Needs a Blob store connected to the project (BLOB_READ_WRITE_TOKEN, or
 *   BLOB_STORE_ID with OIDC).
 * - Locally (not on Vercel, no Blob token): a JSON file in `.data/`, so the
 *   endpoint can be exercised with `npm run dev` without any cloud setup.
 */

export interface WaitlistStore {
  readonly kind: "blob" | "file";
  /** Insert or merge one signup. Returns the stored record. */
  save(entry: WaitlistEntry): Promise<WaitlistEntry>;
  /** Every stored signup (admin read-back). */
  all(): Promise<WaitlistEntry[]>;
}

function envName(): string {
  return process.env.VERCEL_ENV ?? "development";
}

function keyFor(email: string): string {
  return createHash("sha256").update(email).digest("hex");
}

function asEntry(value: unknown): WaitlistEntry | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.email !== "string") return null;
  return {
    email: v.email,
    connectors: Array.isArray(v.connectors)
      ? v.connectors.filter((c): c is string => typeof c === "string")
      : [],
    other: typeof v.other === "string" ? v.other : null,
  };
}

class BlobStore implements WaitlistStore {
  readonly kind = "blob" as const;
  private readonly prefix = `waitlist/${envName()}/`;

  private async read(pathname: string): Promise<WaitlistEntry | null> {
    const res = await get(pathname, { access: "private", useCache: false });
    if (!res || res.statusCode !== 200) return null;
    try {
      return asEntry(JSON.parse(await new Response(res.stream).text()));
    } catch {
      return null;
    }
  }

  async save(entry: WaitlistEntry): Promise<WaitlistEntry> {
    const pathname = `${this.prefix}${keyFor(entry.email)}.json`;
    const merged = mergeEntries(await this.read(pathname), entry);
    await put(pathname, JSON.stringify(merged), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
    return merged;
  }

  async all(): Promise<WaitlistEntry[]> {
    const out: WaitlistEntry[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: this.prefix, cursor });
      const entries = await Promise.all(page.blobs.map((b) => this.read(b.pathname)));
      for (const e of entries) if (e) out.push(e);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return out;
  }
}

class FileStore implements WaitlistStore {
  readonly kind = "file" as const;
  private readonly file = path.join(process.cwd(), ".data", "waitlist.json");
  private queue: Promise<unknown> = Promise.resolve();

  private async load(): Promise<Record<string, WaitlistEntry>> {
    try {
      return JSON.parse(await readFile(this.file, "utf8"));
    } catch {
      return {};
    }
  }

  save(entry: WaitlistEntry): Promise<WaitlistEntry> {
    // Serialize writes so concurrent dev requests don't clobber each other.
    const run = this.queue.then(async () => {
      const db = await this.load();
      const key = keyFor(entry.email);
      const merged = mergeEntries(asEntry(db[key]), entry);
      db[key] = merged;
      await mkdir(path.dirname(this.file), { recursive: true });
      await writeFile(this.file, JSON.stringify(db, null, 2));
      return merged;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  async all(): Promise<WaitlistEntry[]> {
    const db = await this.load();
    return Object.values(db)
      .map(asEntry)
      .filter((e): e is WaitlistEntry => e !== null);
  }
}

let store: WaitlistStore | null | undefined;

/** The configured store, or null when deployed without a Blob store connected. */
export function getWaitlistStore(): WaitlistStore | null {
  if (store !== undefined) return store;
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) {
    store = new BlobStore();
  } else if (!process.env.VERCEL) {
    store = new FileStore();
  } else {
    store = null;
  }
  return store;
}
