"use client";
import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(() => new QueryClient());
  React.useEffect(() => {
    const onChange = () => { void client.invalidateQueries({ queryKey: ["trips-dashboard"] }); };
    const onSignOut = () => { client.clear(); };
    const onSpaceChange = (event: Event) => {
      const detail = (event as CustomEvent<{ spaceId?: string; providerRemoved?: boolean }>).detail;
      const id = detail?.spaceId;
      if (!id) return;
      if (detail?.providerRemoved) {
        const matches = (q: {queryKey: readonly unknown[]}) => ["space-section", "ai-conversation", "ai-conversation-selection"].includes(String(q.queryKey[0])) && q.queryKey[2] === id;
        void client.cancelQueries({predicate: matches}).then(() => client.resetQueries({predicate: matches}));
        return;
      }
      void client.invalidateQueries({ predicate: q => ["space-section","ai-conversation"].includes(String(q.queryKey[0])) && q.queryKey[2] === id });
    };
    window.addEventListener("voyara:trips-changed", onChange);
    window.addEventListener("voyara:session-ended", onSignOut);
    window.addEventListener("voyara:space-changed", onSpaceChange);
    window.addEventListener("voyara:space-cache-changed", onSpaceChange);
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("voyara-cache") : null;
    if (channel) channel.onmessage = event => {
      if (event.data === "session-ended") onSignOut();
      else if (event.data === "trips-changed") onChange();
      else if (event.data?.type === "space-changed" && typeof event.data.spaceId === "string") onSpaceChange(new CustomEvent("change", { detail: { spaceId: event.data.spaceId, providerRemoved: event.data.providerRemoved === true } }));
    };
    return () => { window.removeEventListener("voyara:trips-changed", onChange); window.removeEventListener("voyara:session-ended", onSignOut); window.removeEventListener("voyara:space-changed", onSpaceChange); window.removeEventListener("voyara:space-cache-changed", onSpaceChange); channel?.close(); };
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
