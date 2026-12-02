import { describe, expect, it } from "vitest";
import { buildSpendingSlices, type SpendingSlice } from "@/lib/spending-chart";
const row = (amount: string, index: number, percent = "0"): SpendingSlice => ({ categorySlug: `category-${index}`, label: `Category ${index}`, amountHomeMinor: amount, count: 1, percent, colorHex: "var(--chart-1)" });
describe("spending donut geometry", () => {
  it("uses exact amounts rather than rounded display percentages and closes the circle", () => {
    const { slices } = buildSpendingSlices([row("800", 0, "1"), row("120", 1, "1"), row("80", 2, "1")]);
    expect(slices[0]!.end - slices[0]!.start).toBeCloseTo(288);
    expect(slices[2]!.end).toBe(270);
    expect(slices.every((s) => !/NaN|Infinity/.test(s.path))).toBe(true);
  });
  it("renders a complete ring for one category and no invalid arcs for empty/zero data", () => {
    expect(buildSpendingSlices([row("10", 0)]).slices[0]!.path.match(/A80/g)).toHaveLength(2);
    expect(buildSpendingSlices([row("0", 0)]).slices).toEqual([]);
    expect(buildSpendingSlices([]).callouts).toEqual([]);
  });
  it("keeps large minor units exact without unsafe integer conversions", () => {
    const { slices } = buildSpendingSlices([row("900719925474099300000", 0), row("900719925474099300000", 1)]);
    expect(slices[0]!.end - slices[0]!.start).toBeCloseTo(180);
  });
  it("separates clustered callouts and keeps them inside the mobile viewBox", () => {
    for (const amounts of [[80, 5, 4, 4, 3, 2, 1, 1], [1, 1, 1, 1, 1, 95], [1, 1, 1, 1, 1, 1]]) {
      const { callouts } = buildSpendingSlices(amounts.map((n, index) => row(String(n), index)));
      expect(callouts.length).toBeLessThanOrEqual(6);
      for (const right of [false, true]) {
        const labels = callouts.filter((c) => c.right === right).sort((a,b) => a.labelY - b.labelY);
        labels.forEach((label, index) => {
          expect(label.labelY).toBeGreaterThanOrEqual(32);
          expect(label.labelY).toBeLessThanOrEqual(248);
          if (index) expect(label.labelY - labels[index - 1]!.labelY).toBeGreaterThanOrEqual(32);
        });
      }
    }
  });
});
