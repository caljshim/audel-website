# Waitlist storage

`POST /api/waitlist` stores a waitlist signup on the site's existing Vercel
project using **Vercel Blob** (Vercel's own storage; it has a free usage
allowance that a waitlist stays far below; no new accounts or services). Code: `app/api/waitlist/route.ts`,
`lib/waitlist.ts` (rules, tested), `lib/waitlist-store.ts` (storage).

## Switched off (2026-12-19)

The request box on the home page is hidden (`hidden` attributes in
`public/home.html`) and no Blob store is connected to Production, so production
collects no emails (`POST /api/waitlist` answers `503`). Before turning it on:
add the request box to `public/privacy.html` (Caleb approves the wording),
connect the store to Production, then remove the `hidden` attributes and the
matching test in `lib/home-connectors.test.ts`.

## What we keep

Only the email plus the connector(s) the visitor asked for. No IP, name or user
agent is stored. The form shows this note (`PRIVACY_NOTE` in `lib/waitlist.ts`):

> We keep only your email and any connector you request, to email you at launch
> and decide what to build next. Nothing else is stored, and it is never sold.

Each email is one private JSON blob at `waitlist/<VERCEL_ENV>/<sha256(email)>.json`:

```json
{ "email": "ada@example.com", "connectors": ["notion"], "other": "My bank" }
```

A repeat signup updates the same record (connectors are merged). Preview and
production write under different prefixes, so preview tests never mix with real
signups. The blob's upload time is visible in the Vercel dashboard.

## Request contract (for home.html / t1619)

Same-origin `fetch`, JSON (form-encoded also accepted):

```js
const renderedAt = Date.now(); // when the form is shown
await fetch("/api/waitlist", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    email,                                   // required
    request: { connectors: ["notion"], other: "My bank" }, // optional: slugs + free text (≤80 chars)
    // or the shorthand: connector: "My bank"  (stored as free text)
    website: honeypotInput.value,            // hidden honeypot field, must stay empty
    t: renderedAt,                           // used for the minimum fill-time check
  }),
});
```

Responses: `200 {ok:true}` · `400 {ok:false,error}` invalid email/body ·
`403` cross-origin · `413` body over 4 KB · `429` rate limited (`Retry-After`) ·
`503` no Blob store connected · `500` storage error. Show `error` to the user.

## Spam guard

- Honeypot field `website` (hidden off-screen, `tabIndex=-1`, `aria-hidden`).
- Minimum fill time: submissions under 1.5 s after render are dropped.
- Both return a fake `200 {ok:true}` and store nothing; outside production the
  response carries `X-Waitlist-Ignored: honeypot|too_fast` so it can be tested.
- Same-origin check on the `Origin` header, 4 KB body cap, input normalization
  (slug pattern, 20 connectors max, free text capped and stripped).
- Rate limit: 5 requests per 10 minutes per client, keyed by a salted hash of
  the IP held in memory only. On Vercel this is per function instance (a speed
  bump, not a global cap). For a hard global limit, add a Vercel Firewall rate
  limit rule on `/api/waitlist` in the dashboard (no code change).

## Setup on Vercel (one time; Caleb, in the existing audel-website project)

Nothing here creates a new account or paid service. Blob is part of the
existing Vercel project, and a waitlist stays far inside its free allowance.

1. **Create the Blob store and connect it to Preview.** Vercel dashboard → the
   audel-website project → **Storage** tab → **Create** (or "Connect Store") →
   **Blob**. Name it e.g. `audel-waitlist`, set access to **Private**, and create it.
   In the "Connect to project" step, tick **Preview** (and **Development** if
   you want `vercel env pull` locally). Leave **Production** unticked until a
   production launch is approved. Keep the default env var prefix so the
   variable is named `BLOB_READ_WRITE_TOKEN`. (Stores connected via OIDC set
   `BLOB_STORE_ID` instead; the code accepts either.)
2. **Add the read-back token (optional, Preview only).** Project → Settings →
   Environment Variables → add `WAITLIST_ADMIN_TOKEN` = a long random string
   (e.g. `openssl rand -hex 24`), environment **Preview** only. Without it,
   `GET /api/waitlist` returns 404 and signups can still be read in the
   dashboard (Storage → the store → browse `waitlist/preview/`).
3. **Deploy a preview of the branch.** Push the branch to the connected Git
   remote (Vercel builds a preview automatically), or from a logged-in
   checkout run `vercel deploy` (no `--prod`). Env vars only apply to builds
   made after they were added, so redeploy if the preview existed already.
4. **Run the preview checks below** and delete the test blobs afterwards
   (Storage → the store → `waitlist/preview/` → delete), so a later
   production launch starts clean. Preview and production use different
   prefixes in any case.
5. **Optional, for a hard global rate limit:** Project → Firewall → add a
   rate-limit rule on path `/api/waitlist`, method POST (for example 10 requests
   per minute per IP). The in-code limiter is per function instance only.

When production is approved later: connect the same store to **Production**
(entries go under `waitlist/production/`), and do not set
`WAITLIST_ADMIN_TOKEN` in Production unless you want the read-back there.

## Testing a preview build

```bash
U=https://<preview-url>/api/waitlist
# store + read back
curl -s -X POST $U -H 'content-type: application/json' \
  -d '{"email":"preview-test@example.com","connector":"Notion"}'
curl -s $U -H "authorization: Bearer $WAITLIST_ADMIN_TOKEN"   # lists env=preview entries
# spam guard (expect 200 + X-Waitlist-Ignored, and nothing new in the read-back)
curl -si -X POST $U -H 'content-type: application/json' -d '{"email":"bot@x.co","website":"x"}'
curl -si -X POST $U -H 'content-type: application/json' -d "{\"email\":\"bot@x.co\",\"t\":$(date +%s)000}"
# rate limit (expect 429 by the 6th call on a warm instance)
for i in 1 2 3 4 5 6 7; do curl -s -o /dev/null -w '%{http_code} ' -X POST $U -H 'content-type: application/json' -d '{"email":"nope"}'; done
```

If Vercel Deployment Protection is on for previews, add
`-H "x-vercel-protection-bypass: <secret>"` or test from a logged-in browser.

## Local

`npm run dev`: with no Blob token and not on Vercel, signups go to
`.data/waitlist.json` (git-ignored). `WAITLIST_ADMIN_TOKEN=x npm run dev` enables
the read-back. `npm test` runs the rule tests (`lib/waitlist.test.ts`) and the
Blob-path test (`lib/waitlist-store.test.ts`), which drives the real
`@vercel/blob` put/get/list calls against an in-memory mock of the Blob API
(no network): private access, one fixed pathname per email, merge on repeat
signup, `waitlist/<env>/` prefix isolation, list pagination.

## Verification status

Verified locally (Dec 2026): `npm test` 11/11, `tsc`, `eslint`, `next build`,
and `next start` end to end with the file store: store, merge, admin
read-back (401 without the token), honeypot and too-fast submissions return
200 and store nothing, cross-origin 403, 429 after 5 requests, plus a browser
form submit. Mutating the store (dropping the merge or the env prefix) fails
the Blob-path test.

Not yet verified: a real preview deploy against a real Blob store. That needs
the setup above, which a worker could not do (Vercel CLI not logged in).
