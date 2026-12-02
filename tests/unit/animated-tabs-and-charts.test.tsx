// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CategorySpendingChart } from "@/components/shared/category-spending-chart";
afterEach(cleanup);
describe("animated tabs and spending chart accessibility", () => {
  it("preserves Radix selection, disabled state and panel semantics", () => {
    render(<Tabs defaultValue="a"><TabsList><TabsTrigger value="a">Charts</TabsTrigger><TabsTrigger value="b">Details</TabsTrigger><TabsTrigger value="c" disabled>Disabled</TabsTrigger></TabsList><TabsContent value="a">Chart content</TabsContent><TabsContent value="b">Detail content</TabsContent></Tabs>);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Details" }), { button: 0, ctrlKey: false });
    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Detail content");
    expect(screen.getByRole("tab", { name: "Disabled" })).toBeDisabled();
    expect(document.querySelectorAll("[data-tab-indicator]")).toHaveLength(1);
  });
  it("shows exact amounts and exposes touch slices with keyboard activation and real filter links", () => {
    render(<CategorySpendingChart spaceId="space" currencyCode="VND" expenseCount={3} data={[{ categorySlug: "restaurants", label: "Nhà hàng / quán ăn", amountHomeMinor: "123456789", percent: "100", count: 3, colorHex: "var(--chart-1)" }]} />);
    const slice = screen.getByRole("button", { name: /Nhà hàng.*100%/ });
    fireEvent.keyDown(slice, { key: "Enter" });
    expect(slice).toHaveAttribute("aria-pressed", "true");
    const link = screen.getByRole("link", { name: /Nhà hàng/ });
    expect(link).toHaveAttribute("href", "/s/space/expenses?category=restaurants");
    expect(link).toHaveTextContent("123.456.789");
    expect(link).toHaveTextContent("VND");
  });
});
