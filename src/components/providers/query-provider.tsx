"use client";
import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(() => new QueryClient());
  React.useEffect(() => {
    const onChange = () => { void client.invalidateQueries({ queryKey: ["trips-dashboard"] }); };
    const onSignOut = () => { client.clear(); };
    const onSpaceChange = (event: Event) => {
      const id = (event as CustomEvent<{ spaceId?: string }>).detail?.spaceId;
      if (!id) return;
      void client.invalidateQueries({ predicate: q => q.queryKey[0] === "space-section" && q.queryKey[2] === id });
    };
    window.addEventListener("voyara:trips-changed", onChange);
    window.addEventListener("voyara:session-ended", onSignOut);
    window.addEventListener("voyara:space-changed", onSpaceChange);
    window.addEventListener("voyara:space-cache-changed", onSpaceChange);
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("voyara-cache") : null;
    if (channel) channel.onmessage = event => {
      if (event.data === "session-ended") onSignOut();
      else if (event.data === "trips-changed") onChange();
      else if (event.data?.type === "space-changed" && typeof event.data.spaceId === "string") onSpaceChange(new CustomEvent("change", { detail: { spaceId: event.data.spaceId } }));
    };
    return () => { window.removeEventListener("voyara:trips-changed", onChange); window.removeEventListener("voyara:session-ended", onSignOut); window.removeEventListener("voyara:space-changed", onSpaceChange); window.removeEventListener("voyara:space-cache-changed", onSpaceChange); channel?.close(); };
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
