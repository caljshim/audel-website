"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { LIVE_CONNECTORS, REQUESTABLE_CONNECTORS } from "@/lib/connectors";
import { PRIVACY_NOTE, normalizeEmail } from "@/lib/waitlist";
import { clsx } from "@/lib/clsx";

/**
 * What links today and what does not. Live connectors are listed; not-built
 * ones carry a Request tick box. The request posts the email plus the ticked
 * slugs (and an optional free-text "other") to `/api/waitlist`, which stores
 * one private Blob object per email (docs/waitlist.md).
 */
export function ConnectorList() {
  const uid = useId();
  const [picked, setPicked] = useState<string[]>([]);
  const [other, setOther] = useState("");
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "error" | "sending" | "done">("idle");
  const [message, setMessage] = useState("");
  const honeypot = useRef<HTMLInputElement>(null);
  const renderedAt = useRef(0);
  useEffect(() => {
    renderedAt.current = Date.now();
  }, []);

  const count = picked.length + (other.trim() ? 1 : 0);

  function toggle(slug: string) {
    setPicked((p) => (p.includes(slug) ? p.filter((s) => s !== slug) : [...p, slug]));
    if (state === "error") setState("idle");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state === "sending") return;
    if (count === 0) {
      setMessage("Tick a connector, or write the one you want.");
      setState("error");
      return;
    }
    if (!normalizeEmail(email)) {
      setMessage("Enter a valid email address so we can tell you if it ships.");
      setState("error");
      return;
    }
    setState("sending");
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          request: { connectors: picked, other: other.trim() },
          website: honeypot.current?.value ?? "",
          t: renderedAt.current || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (res.ok && data?.ok) {
        setState("done");
        setMessage("Thanks. Your request is in. We’ll email you only if it ships.");
        return;
      }
      setMessage(data?.error ?? "Something went wrong. Please try again.");
    } catch {
      setMessage("Network error. Please try again.");
    }
    setState("error");
  }

  return (
    <section id="connectors" className="sheet scroll-mt-20 border-b border-rule py-20 sm:py-24">
      <SectionHeading
        name="Connectors"
        title={<>What links today, and what doesn&rsquo;t yet</>}
        intro="Every connector is labelled. Live ones work in the app now. Not built ones don’t exist yet: tick the ones you’d use and we’ll know what to build first."
      />

      <div className="mt-12 grid gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <h3 className="text-[17px] font-bold tracking-[-0.01em]">
            Live now <span className="font-medium text-meta">{LIVE_CONNECTORS.length}</span>
          </h3>
          <ul className="mt-3 border-t border-rule">
            {LIVE_CONNECTORS.map((c) => (
              <li key={c.name} className="border-b border-rule-faint py-3.5">
                <p className="flex items-center gap-2 text-[16px] font-semibold">
                  {c.name}
                  <span className="rounded-full bg-pine/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-pine">
                    Live
                  </span>
                </p>
                <p className="mt-1 text-[15px] leading-[1.5] text-prose">{c.feeds}</p>
                {c.limit ? <p className="mt-1 text-[13px] text-meta">{c.limit}</p> : null}
              </li>
            ))}
          </ul>
        </div>

        <form onSubmit={submit} noValidate id="connector-request" className="relative">
          <h3 className="text-[17px] font-bold tracking-[-0.01em]">
            Not built yet{" "}
            <span className="font-medium text-meta">{REQUESTABLE_CONNECTORS.length}</span>
          </h3>
          <ul className="mt-3 border-t border-rule">
            {REQUESTABLE_CONNECTORS.map((c) => {
              const boxId = `${uid}-${c.slug}`;
              return (
                <li
                  key={c.slug}
                  className="flex items-start justify-between gap-4 border-b border-rule-faint py-3.5"
                >
                  <div>
                    <p className="flex items-center gap-2 text-[16px] font-semibold">
                      {c.name}
                      <span className="rounded-full bg-label/[0.06] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-meta">
                        Not built
                      </span>
                    </p>
                    <p className="mt-1 text-[15px] leading-[1.5] text-prose">{c.feeds}</p>
                  </div>
                  <label
                    htmlFor={boxId}
                    className="flex shrink-0 cursor-pointer items-center gap-2 pt-0.5 text-[14px] font-semibold text-pine"
                  >
                    <input
                      id={boxId}
                      type="checkbox"
                      name="connector"
                      value={c.slug}
                      checked={picked.includes(c.slug)}
                      onChange={() => toggle(c.slug)}
                      aria-label={`Request ${c.name}`}
                      className="size-5 accent-pine"
                    />
                    Request
                  </label>
                </li>
              );
            })}
          </ul>

          <div className="mt-5">
            <label htmlFor={`${uid}-other`} className="text-[14px] font-semibold">
              Something else?
            </label>
            <input
              id={`${uid}-other`}
              type="text"
              name="other"
              maxLength={80}
              autoComplete="off"
              placeholder="e.g. Withings, Fitbit, Peloton"
              value={other}
              onChange={(e) => {
                setOther(e.target.value);
                if (state === "error") setState("idle");
              }}
              className="mt-1.5 block w-full rounded-[14px] bg-label/[0.05] px-4 py-3 text-[16px] outline-none focus:bg-label/[0.08]"
            />
          </div>

          <p className="mt-4 text-[13px] text-meta">
            Not built means not built: there is no date for any of these. A request tells us
            what to build first. It isn&rsquo;t a promise.
          </p>

          <div className="mt-5">
            <label htmlFor={`${uid}-email`} className="text-[14px] font-semibold">
              Your email, so we can tell you if it ships
            </label>
            <input
              id={`${uid}-email`}
              type="email"
              name="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@email.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (state === "error") setState("idle");
              }}
              aria-invalid={state === "error"}
              className="mt-1.5 block w-full rounded-[14px] bg-label/[0.05] px-4 py-3 text-[16px] outline-none focus:bg-label/[0.08]"
            />
          </div>

          {/* Honeypot: hidden from people and assistive tech; bots fill it in. */}
          <input
            ref={honeypot}
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden
            className="absolute -left-[9999px] h-0 w-0 opacity-0"
          />

          <div className="mt-5 flex flex-wrap items-center gap-4">
            <button
              type="submit"
              disabled={state === "sending" || state === "done"}
              className="rounded-[14px] bg-pine px-6 py-3 text-[16px] font-semibold text-on-pine transition-opacity duration-150 active:opacity-60 disabled:opacity-60"
            >
              {state === "sending" ? "Sending…" : "Send my request"}
            </button>
            <span className="text-[13px] text-meta">
              {count
                ? `${count} ${count === 1 ? "request" : "requests"} to send.`
                : "Tick a connector or write one in."}
            </span>
          </div>

          <p className="mt-4 text-[13px] text-meta">{PRIVACY_NOTE}</p>
          <p
            role="status"
            aria-live="polite"
            className={clsx(
              "mt-3 text-[15px] font-semibold",
              state === "error" ? "text-copper" : "text-pine",
              !message || (state !== "error" && state !== "done") ? "hidden" : "",
            )}
          >
            {message}
          </p>
        </form>
      </div>

      <p className="mt-10 max-w-[60ch] text-[15px] text-prose">
        Any app that writes to Apple Health works through it, not only these. Anything else
        can still be logged by telling Audel.
      </p>
    </section>
  );
}
