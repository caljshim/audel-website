"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check } from "lucide-react";
import { clsx } from "@/lib/clsx";
import { normalizeEmail } from "@/lib/waitlist";

/**
 * Off unless the site is built with NEXT_PUBLIC_WAITLIST_RETRY=1. When on, a
 * signup that fails or gets no answer keeps the email and offers "Try again".
 */
const RETRY = process.env.NEXT_PUBLIC_WAITLIST_RETRY === "1";
/** Stop waiting for the server after this long. */
const REPLY_LIMIT_MS = 10_000;
/**
 * The server answers OK without saving when a form is sent within 1.5 seconds
 * of loading (its bot trap), which autofill can do. Hold the send until this
 * long after loading so an OK means the signup was saved.
 */
const SEND_NOT_BEFORE_MS = 3_000;

type Problem = { title: string; detail?: string };

const NOT_SAVED: Problem = {
  title: "You’re not on the list yet.",
  detail: "We couldn’t save your signup. Your email is still here.",
};
const UNCONFIRMED: Problem = {
  title: "We couldn’t confirm your signup.",
  detail: "No answer from the server. Trying again won’t add you twice.",
};
const TOO_MANY: Problem = {
  title: "Too many attempts.",
  detail: "Wait about 10 minutes, then try again.",
};
const CLOSED: Problem = { title: "The waitlist is not accepting signups right now." };

/**
 * Sends one signup. Resolves to null once the server confirms it, otherwise to
 * the problem to show. It settles once, so an answer that arrives after the
 * time limit is ignored. Sending again is safe: the server keeps one entry per
 * email.
 */
async function sendSignup(
  signup: { email: string; website: string; t?: number },
  holdMs: number,
): Promise<Problem | null> {
  if (holdMs > 0) await new Promise((resolve) => setTimeout(resolve, holdMs));

  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null);
      abort.abort();
    }, REPLY_LIMIT_MS);
  });
  const reply = fetch("/api/waitlist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(signup),
    signal: abort.signal,
  })
    .then(async (res) => ({
      status: res.status,
      ok: ((await res.json()) as { ok?: boolean } | null)?.ok,
    }))
    .catch(() => null);
  const answer = await Promise.race([reply, timeUp]);
  clearTimeout(timer);

  if (answer?.status === 200 && answer.ok === true) return null;
  // Only the signup route's own "no" means it was not saved. A dropped
  // connection or a host error page leaves that unknown.
  if (answer?.ok !== false) return UNCONFIRMED;
  if (answer.status === 429) return TOO_MANY;
  if (answer.status === 503) return CLOSED;
  return NOT_SAVED;
}

/**
 * Waitlist capture. Posts the email to `/api/waitlist` (see docs/waitlist.md).
 * The hidden `website` field is a honeypot and `t` is the render time; both
 * are checked server-side.
 */
export function Waitlist({
  variant = "paper",
  note = "Coming soon to iOS. One email, on launch day.",
  className,
}: {
  /** "paper" sits on the sheet; "on-pine" sits on the one brand surface */
  variant?: "paper" | "on-pine";
  note?: string;
  className?: string;
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "error" | "sending" | "done">("idle");
  /** Set after a send that did not end in a confirmed signup (RETRY only). */
  const [problem, setProblem] = useState<Problem | null>(null);
  /** Blocks a second tap that lands before the "sending" state renders. */
  const inFlight = useRef(false);
  const [error, setError] = useState("Enter a valid email address to join.");
  const honeypot = useRef<HTMLInputElement>(null);
  const renderedAt = useRef(0);
  useEffect(() => {
    renderedAt.current = Date.now();
  }, []);

  const onPine = variant === "on-pine";
  const locked = RETRY && state === "sending";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state === "sending" || inFlight.current) return;
    if (!normalizeEmail(email)) {
      setError("Enter a valid email address to join.");
      setState("error");
      return;
    }
    if (RETRY) {
      inFlight.current = true;
      setProblem(null);
      setState("sending");
      const sinceLoad = Date.now() - renderedAt.current;
      const failed = await sendSignup(
        {
          email,
          website: honeypot.current?.value ?? "",
          t: renderedAt.current || undefined,
        },
        Math.min(SEND_NOT_BEFORE_MS - sinceLoad, SEND_NOT_BEFORE_MS),
      );
      inFlight.current = false;
      setProblem(failed);
      setState(failed ? "idle" : "done");
      return;
    }
    setState("sending");
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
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
        return;
      }
      setError(data?.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Network error. Please try again.");
    }
    setState("error");
  }

  if (state === "done") {
    return (
      <div
        className={clsx(
          "flex items-center gap-3 rounded-[14px] px-4 py-3.5",
          onPine ? "bg-on-pine/[0.13] text-on-pine" : "bg-pine/[0.10] text-pine",
          className,
        )}
        role="status"
      >
        <span
          className={clsx(
            "grid size-7 shrink-0 place-items-center rounded-full",
            onPine ? "bg-on-pine text-pine" : "bg-pine text-on-pine",
          )}
        >
          <Check className="size-4 stroke-[3]" aria-hidden />
        </span>
        <span className="text-[15px] font-semibold">
          You&rsquo;re on the list. We&rsquo;ll email you the day it ships.
        </span>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className={clsx("relative w-full", className)}>
      <div className="flex flex-col gap-2 sm:flex-row">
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
        <label htmlFor={id} className="sr-only">
          Email address
        </label>
        <input
          id={id}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@email.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (state === "error") setState("idle");
            setProblem(null);
          }}
          readOnly={locked}
          aria-invalid={state === "error"}
          className={clsx(
            "min-w-0 flex-1 rounded-[14px] px-4 py-3 text-[16px] outline-none transition-colors",
            onPine
              ? "bg-on-pine/[0.13] text-on-pine placeholder:text-on-pine/65 focus:bg-on-pine/[0.18]"
              : "bg-label/[0.05] text-label placeholder:text-meta focus:bg-label/[0.08]",
            state === "error" && !onPine && "ring-1 ring-copper",
            locked && (onPine ? "text-on-pine/70" : "text-meta"),
          )}
        />
        <button
          type="submit"
          // With RETRY on, stay focusable while sending so keyboard users are
          // still on the button when it turns into "Try again".
          disabled={!RETRY && state === "sending"}
          aria-disabled={locked || undefined}
          className={clsx(
            "shrink-0 rounded-[14px] px-6 py-3 text-[16px] font-semibold transition-opacity duration-150 active:opacity-60",
            onPine
              ? "bg-on-pine text-pine"
              : "bg-pine text-on-pine",
            locked && "opacity-60",
          )}
        >
          {state === "sending" ? "Joining…" : problem ? "Try again" : "Join waitlist"}
        </button>
      </div>
      {problem ? (
        <div
          role="alert"
          className={clsx(
            "mt-3 rounded-[14px] border-l-[3px] px-3.5 py-3 text-[14px] leading-[1.45]",
            onPine
              ? "border-on-pine bg-on-pine/[0.13] text-on-pine"
              : "border-copper bg-copper/[0.09] text-label",
          )}
        >
          <strong className={clsx("block", !onPine && "text-copper")}>{problem.title}</strong>
          {problem.detail}
        </div>
      ) : (
        <p
          className={clsx(
            "mt-2.5 text-[13px]",
            state === "error"
              ? onPine
                ? "text-on-pine"
                : "text-copper"
              : onPine
                ? "text-on-pine/70"
                : "text-meta",
          )}
        >
          {state === "error" ? error : locked ? "One moment. Keep this page open." : note}
        </p>
      )}
    </form>
  );
}
