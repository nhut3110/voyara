export interface SpendingSlice {
  categorySlug: string;
  label: string;
  amountHomeMinor: string;
  count: number;
  percent: string;
  colorHex: string;
  isAggregatedRest?: boolean;
}
const point = (angle: number, radius: number) => ({ x: 160 + Math.cos(angle * Math.PI / 180) * radius, y: 140 + Math.sin(angle * Math.PI / 180) * radius });

export function donutPath(start: number, end: number): string {
  const a = point(start, 80), b = point(end, 80), c = point(end, 49), d = point(start, 49);
  if (end - start >= 359.999) return `M160 60 A80 80 0 1 1 160 220 A80 80 0 1 1 160 60 M160 91 A49 49 0 1 0 160 189 A49 49 0 1 0 160 91 Z`;
  const large = end - start > 180 ? 1 : 0;
  return `M${a.x} ${a.y} A80 80 0 ${large} 1 ${b.x} ${b.y} L${c.x} ${c.y} A49 49 0 ${large} 0 ${d.x} ${d.y} Z`;
}

/** Exact minor units determine geometry; rounded display percentages never determine slice size. */
export function buildSpendingSlices(data: readonly SpendingSlice[]) {
  const positive = data.filter((item) => /^\d+$/.test(item.amountHomeMinor) && BigInt(item.amountHomeMinor) > 0n);
  const total = positive.reduce((sum, item) => sum + BigInt(item.amountHomeMinor), 0n);
  let angle = -90;
  const slices = positive.map((item, index) => {
    const sweep = index === positive.length - 1 ? 270 - angle : Number(BigInt(item.amountHomeMinor) * 1_000_000_000n / total) / 1_000_000_000 * 360;
    const start = angle;
    angle += sweep;
    const middle = start + sweep / 2;
    return { ...item, start, end: angle, middle, path: donutPath(start, angle), anchor: point(middle, 83) };
  });
  const callouts = slices.filter((item) => item.end - item.start >= 1.5).slice(0, 6).map((item) => ({ ...item, right: Math.cos(item.middle * Math.PI / 180) >= 0, labelY: point(item.middle, 108).y }));
  for (const right of [false, true]) {
    const side = callouts.filter((item) => item.right === right).sort((a, b) => a.labelY - b.labelY);
    side.forEach((item, index) => { item.labelY = Math.max(32, item.labelY, index ? side[index - 1]!.labelY + 32 : 32); });
    if (side.length) side[side.length - 1]!.labelY = Math.min(248, side[side.length - 1]!.labelY);
    for (let index = side.length - 2; index >= 0; index--) {
      side[index]!.labelY = Math.min(side[index]!.labelY, side[index + 1]!.labelY - 32);
    }
  }
  return { slices, callouts };
}
