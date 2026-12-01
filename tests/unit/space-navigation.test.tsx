// @vitest-environment jsdom
import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SpaceNavigationProvider, SpaceRouteContent, useSpaceNavigation } from "@/components/shared/space-navigation";
let route = "/s/id/overview/detail";
vi.mock("next/navigation", () => ({ usePathname: () => route }));
function Nav() {
  const { activePath, navigate } = useSpaceNavigation();
  return <><div data-testid="active">{activePath}</div><button onClick={() => navigate("/s/id/expenses")}>Expenses</button><SpaceRouteContent userId="user" spaceId="other"><span>Page content</span></SpaceRouteContent></>;
}
describe("space navigation", () => {
  it("updates the active destination immediately and clears it after commit and browser back", () => {
    route = "/s/id/overview/detail";
    const view = render(<SpaceNavigationProvider><Nav /></SpaceNavigationProvider>);
    fireEvent.click(screen.getByText("Expenses"));
    expect(screen.getByTestId("active").textContent).toBe("/s/id/expenses");
    expect(screen.queryByText("Page content")).toBeNull();
    expect(screen.getByRole("status")).toBeTruthy();
    route = "/s/id/expenses";
    view.rerender(<SpaceNavigationProvider><Nav /></SpaceNavigationProvider>);
    expect(screen.getByText("Page content")).toBeTruthy();
    route = "/s/id/overview/detail";
    view.rerender(<SpaceNavigationProvider><Nav /></SpaceNavigationProvider>);
    expect(screen.getByTestId("active").textContent).toBe("/s/id/overview/detail");
    expect(screen.getByText("Page content")).toBeTruthy();
    view.unmount();
  });
});
