"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { buildConnectorRequest, type ConnectorRequest } from "@/lib/connectors";

type Ctx = {
  selected: ReadonlySet<string>;
  toggle: (slug: string) => void;
  other: string;
  setOther: (value: string) => void;
  /** Normalized request, ready to send with the waitlist email. */
  request: ConnectorRequest;
};

const ConnectorRequestsContext = createContext<Ctx | null>(null);

/**
 * Holds the connector wishlist so the connector list and every waitlist form
 * share one selection. Front-end only: nothing leaves the browser until the
 * waitlist storage build wires `request` to an endpoint.
 */
export function ConnectorRequestsProvider({ children }: { children: React.ReactNode }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [other, setOther] = useState("");

  const value = useMemo<Ctx>(
    () => ({
      selected,
      toggle: (slug) =>
        setSelected((prev) => {
          const next = new Set(prev);
          if (next.has(slug)) next.delete(slug);
          else next.add(slug);
          return next;
        }),
      other,
      setOther,
      request: buildConnectorRequest(selected, other),
    }),
    [selected, other],
  );

  return (
    <ConnectorRequestsContext.Provider value={value}>{children}</ConnectorRequestsContext.Provider>
  );
}

/** Null outside the provider, so the waitlist still works on its own. */
export function useConnectorRequests(): Ctx | null {
  return useContext(ConnectorRequestsContext);
}
