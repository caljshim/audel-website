"use client";

import { useId } from "react";
import { ArrowRight, Check, CircleDashed } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { TagBadge } from "@/components/ui/TagBadge";
import { useConnectorRequests } from "@/components/ConnectorRequests";
import { clsx } from "@/lib/clsx";
import {
  NOT_BUILT_LIMITS,
  OTHER_MAX_LENGTH,
  STATUS_LABEL,
  connectorsByStatus,
  requestCount,
  type Connector,
} from "@/lib/connectors";

function StatusBadge({ status }: { status: Connector["status"] }) {
  return status === "live" ? (
    <TagBadge icon={Check} tone="brand">
      {STATUS_LABEL.live}
    </TagBadge>
  ) : (
    <TagBadge icon={CircleDashed} tone="muted">
      {STATUS_LABEL.not_built}
    </TagBadge>
  );
}

function Row({ c, children }: { c: Connector; children?: React.ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-4 border-t border-line py-4 first:border-t-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="font-display text-[15px] font-bold">{c.name}</h4>
          <StatusBadge status={c.status} />
        </div>
        <p className="mt-1 text-sm leading-relaxed text-muted">{c.covers}</p>
        {c.limit ? <p className="mt-1 text-xs text-faint">{c.limit}</p> : null}
      </div>
      {children}
    </li>
  );
}

export function Connectors() {
  const ctx = useConnectorRequests();
  const otherId = useId();
  const live = connectorsByStatus("live");
  const notBuilt = connectorsByStatus("not_built");
  const count = ctx ? requestCount(ctx.request) : 0;

  return (
    <section id="connectors" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-20 sm:py-28">
      <SectionHeading
        eyebrow="Connectors"
        title="What links today, and what doesn't yet."
        intro="Every connector is labelled. Live ones work in the app now. Not built ones don't exist yet: tick the ones you'd use and we'll know what to build first."
      />

      <div className="mt-12 grid gap-4 lg:grid-cols-2">
        <Reveal className="app-surface p-6">
          <h3 className="text-sm font-semibold text-brand">Live now ({live.length})</h3>
          <ul className="mt-2">
            {live.map((c) => (
              <Row key={c.slug} c={c} />
            ))}
          </ul>
        </Reveal>

        <Reveal delay={90} className="app-surface p-6">
          <h3 className="text-sm font-semibold text-muted">Not built ({notBuilt.length})</h3>
          <fieldset className="mt-2">
            <legend className="sr-only">Request connectors that aren&rsquo;t built yet</legend>
            <ul>
              {notBuilt.map((c) => {
                const checked = ctx?.selected.has(c.slug) ?? false;
                return (
                  <Row key={c.slug} c={c}>
                    <label
                      className={clsx(
                        "inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition-colors",
                        checked
                          ? "bg-brand text-on-brand ring-brand"
                          : "bg-card text-ink ring-line hover:ring-brand/40",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="size-3.5 accent-brand"
                        checked={checked}
                        onChange={() => ctx?.toggle(c.slug)}
                        aria-label={`Request ${c.name}`}
                      />
                      Request
                    </label>
                  </Row>
                );
              })}
            </ul>

            <div className="mt-2 border-t border-line pt-4">
              <label htmlFor={otherId} className="text-sm font-semibold">
                Something else?
              </label>
              <input
                id={otherId}
                type="text"
                maxLength={OTHER_MAX_LENGTH}
                placeholder="e.g. Withings, Fitbit, Peloton"
                value={ctx?.other ?? ""}
                onChange={(e) => ctx?.setOther(e.target.value)}
                className="mt-2 w-full rounded-full bg-card-2 px-4 py-2.5 text-[15px] text-ink outline-none ring-1 ring-line placeholder:text-faint focus:ring-brand/50"
              />
            </div>
          </fieldset>

          <p className="mt-4 rounded-chip bg-ink/5 px-3 py-2 text-xs leading-relaxed text-muted">
            {NOT_BUILT_LIMITS}
          </p>

          <a
            href="#waitlist"
            className={clsx(
              "group mt-5 inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold transition-colors",
              count > 0
                ? "bg-brand text-on-brand hover:bg-brand-strong"
                : "bg-ink/6 text-muted",
            )}
          >
            {count > 0
              ? `Add ${count} request${count === 1 ? "" : "s"} to your waitlist sign-up`
              : "Tick a connector to request it"}
            <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
          </a>
        </Reveal>
      </div>
    </section>
  );
}
