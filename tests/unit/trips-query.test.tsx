// @vitest-environment jsdom
import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTripsDashboard } from "@/lib/trips-query";
import { apiFetch } from "@/lib/api-client";
vi.mock("@/lib/api-client", () => ({
  apiFetch: vi.fn(),
  ClientApiError: class ClientApiError extends Error { status = 401; },
}));
function Probe({ userId }: { userId: string }) {
  const query = useTripsDashboard(userId);
  return <div>{query.data?.ownedCount ?? "loading"}</div>;
}
describe("trips dashboard cache", () => {
  it("reuses a fresh result on return, separates accounts and refetches after invalidation", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    vi.mocked(apiFetch).mockReset().mockResolvedValueOnce({ userId: "a", ownedCount: 2 }).mockResolvedValueOnce({ userId: "a", ownedCount: 3 }).mockResolvedValueOnce({ userId: "b", ownedCount: 7 });
    const mount = (userId: string) => render(<QueryClientProvider client={client}><Probe userId={userId} /></QueryClientProvider>);
    let view = mount("a");
    await screen.findByText("2");
    view.unmount();
    view = mount("a");
    expect(screen.getByText("2")).toBeTruthy();
    expect(apiFetch).toHaveBeenCalledTimes(1);
    await client.invalidateQueries({ queryKey: ["trips-dashboard"] });
    await screen.findByText("3");
    expect(apiFetch).toHaveBeenCalledTimes(2);
    view.unmount();
    mount("b");
    await screen.findByText("7");
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(3));
    cleanup(); client.clear();
  });
});
