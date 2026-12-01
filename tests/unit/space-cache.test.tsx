// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useQuery } from "@tanstack/react-query";
import { QueryProvider } from "@/components/providers/query-provider";

let reads = 0;
function Section({ user, space }: { user: string; space: string }) {
  const query = useQuery({ queryKey: ["space-section", user, space, "overview", ""], staleTime: 30_000, queryFn: async () => ++reads });
  return <div data-testid="value">{query.data ?? "loading"}</div>;
}
function App() {
  const [section, setSection] = React.useState(true);
  return <QueryProvider><button onClick={() => setSection(!section)}>toggle</button>{section && <Section user="a" space="one" />}</QueryProvider>;
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe("space query cache", () => {
  it("reuses loaded data on return and invalidates the affected space on a live event", async () => {
    reads = 0;
    render(<App />);
    await screen.findByText("1");
    fireEvent.click(screen.getByText("toggle"));
    fireEvent.click(screen.getByText("toggle"));
    expect(screen.getByTestId("value").textContent).toBe("1");
    expect(reads).toBe(1);
    window.dispatchEvent(new CustomEvent("voyara:space-changed", { detail: { spaceId: "other" } }));
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(reads).toBe(1);
    window.dispatchEvent(new CustomEvent("voyara:space-changed", { detail: { spaceId: "one" } }));
    await waitFor(() => expect(screen.getByTestId("value").textContent).toBe("2"));
  });
});
