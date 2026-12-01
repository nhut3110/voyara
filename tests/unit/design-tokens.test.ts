import { describe, expect, it } from "vitest";
import designTokens from "@contracts/design-tokens.json";
import brandAssets from "@contracts/brand-assets.json";
import { computeContrastRatio } from "@/lib/design-tokens";

describe("Design system & brand asset contracts (DS-01..03)", () => {
  it.each(["colors", "colorsDark"] as const)("satisfies every contrast check for %s", (theme) => {
    const colors = designTokens[theme] as Record<string, string>;
    for (const check of designTokens.contrastChecks) {
      const fg = colors[check.foreground];
      const bg = colors[check.background];
      expect(fg, `missing foreground token ${check.foreground}`).toBeDefined();
      expect(bg, `missing background token ${check.background}`).toBeDefined();
      const ratio = computeContrastRatio(fg!, bg!);
      expect(
        ratio,
        `${theme}: ${check.foreground} (${fg}) on ${check.background} (${bg}) expected >= ${check.minimum}, got ${ratio.toFixed(2)}`
      ).toBeGreaterThanOrEqual(check.minimum);
    }
  });

  it("keeps light and dark palettes key-for-key identical", () => {
    expect(Object.keys(designTokens.colorsDark).sort()).toEqual(Object.keys(designTokens.colors).sort());
    expect(designTokens.chartDark).toHaveLength(designTokens.chart.length);
  });

  it("preserves canonical brand asset dimensions and metadata contract", () => {
    expect(brandAssets.logo.path).toBe("/brand/voyara-logo.svg");
    expect(brandAssets.logo.width).toBe(512);
    expect(brandAssets.logo.height).toBe(512);
    expect(brandAssets.open_graph.path).toBe("/og/voyara-og.png");
    expect(brandAssets.open_graph.width).toBe(1376);
    expect(brandAssets.open_graph.height).toBe(768);
  });
});
