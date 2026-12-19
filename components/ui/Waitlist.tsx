"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check } from "lucide-react";
import { clsx } from "@/lib/clsx";
import { normalizeEmail } from "@/lib/waitlist";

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
  const [error, setError] = useState("Enter a valid email address to join.");
  const honeypot = useRef<HTMLInputElement>(null);
  const renderedAt = useRef(0);
  useEffect(() => {
    renderedAt.current = Date.now();
  }, []);

  const onPine = variant === "on-pine";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state === "sending") return;
    if (!normalizeEmail(email)) {
      setError("Enter a valid email address to join.");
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
          }}
          aria-invalid={state === "error"}
          className={clsx(
            "min-w-0 flex-1 rounded-[14px] px-4 py-3 text-[16px] outline-none transition-colors",
            onPine
              ? "bg-on-pine/[0.13] text-on-pine placeholder:text-on-pine/65 focus:bg-on-pine/[0.18]"
              : "bg-label/[0.05] text-label placeholder:text-meta focus:bg-label/[0.08]",
            state === "error" && !onPine && "ring-1 ring-copper",
          )}
        />
        <button
          type="submit"
          disabled={state === "sending"}
          className={clsx(
            "shrink-0 rounded-[14px] px-6 py-3 text-[16px] font-semibold transition-opacity duration-150 active:opacity-60",
            onPine
              ? "bg-on-pine text-pine"
              : "bg-pine text-on-pine",
          )}
        >
          {state === "sending" ? "Joining…" : "Join waitlist"}
        </button>
      </div>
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
        {state === "error" ? error : note}
      </p>
    </form>
  );
}
