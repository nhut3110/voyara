import designTokensJson from "@contracts/design-tokens.json";

export const DESIGN_TOKENS = designTokensJson;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  if (clean.length !== 6) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  const num = Number.parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function srgbChannelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

export function computeContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const CHART_PALETTE = designTokensJson.chart;

/**
 * Deterministic chart color assignment from stable slug (never index-dependent after filter).
 * Returns a theme-aware CSS color (`var(--chart-N)`) so the same series keeps its hue
 * identity in both light and dark mode.
 */
export function getStableChartColorForSlug(slug: string, fallbackIndex = 0): string {
  const preferred: Record<string, number> = designTokensJson.chartCategoryAssignments;
  if (preferred[slug]) return `var(--chart-${preferred[slug]})`;
  let hash = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    hash ^= slug.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash + fallbackIndex * 0) % CHART_PALETTE.length;
  return `var(--chart-${idx + 1})`;
}

export const CHART_REST_COLOR = `var(--chart-${CHART_PALETTE.length})`;
