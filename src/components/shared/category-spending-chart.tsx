"use client";
import * as React from "react";
import Link from "next/link";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { CategoryGlyph } from "@/components/shared/category-icon";
import { MoneyDisplay } from "@/components/shared/money-display";
import { useAppLocale } from "@/i18n/client";
import { buildSpendingSlices, type SpendingSlice } from "@/lib/spending-chart";
import { formatMinorAmount } from "@/lib/money";
import { cn } from "@/lib/utils";

gsap.registerPlugin(useGSAP);

export function CategorySpendingChart({ data, spaceId, currencyCode, expenseCount }: { data: SpendingSlice[]; spaceId: string; currencyCode: string; expenseCount: number }) {
  const en = useAppLocale() === "en";
  const locale = en ? "en-US" : "vi-VN";
  const [selected, setSelected] = React.useState<string | null>(null);
  const root = React.useRef<HTMLDivElement>(null);
  const { slices, callouts } = React.useMemo(() => buildSpendingSlices(data), [data]);
  const active = slices.find((slice) => slice.categorySlug === selected);
  const fingerprint = slices.map((slice) => `${slice.categorySlug}:${slice.amountHomeMinor}`).join("|");
  useGSAP(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo("[data-spending-ring]", { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.45, transformOrigin: "50% 50%", ease: "power2.out", clearProps: "transform,opacity" });
    });
    return () => media.revert();
  }, { scope: root, dependencies: [fingerprint], revertOnUpdate: true });
  const percentage = (value: string) => `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(Number(value))}%`;

  return <div ref={root} className="flex min-w-0 flex-col gap-2 lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-center lg:gap-8">
    <div className="relative mx-auto w-full max-w-[360px]">
      <svg viewBox="0 0 320 280" className="block w-full overflow-visible" role="group" aria-label={en ? "Spending by category" : "Tỷ trọng chi theo danh mục"}>
        <circle cx="160" cy="140" r="64.5" fill="none" stroke="var(--muted)" strokeWidth="31" />
        <g data-spending-ring>
          {slices.map((slice) => <g key={slice.categorySlug} role="button" tabIndex={0} aria-pressed={active?.categorySlug === slice.categorySlug} aria-label={`${slice.label}: ${percentage(slice.percent)}, ${formatMinorAmount(slice.amountHomeMinor, currencyCode, locale)}`} onClick={() => setSelected(selected === slice.categorySlug ? null : slice.categorySlug)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelected(selected === slice.categorySlug ? null : slice.categorySlug); } }} className="cursor-pointer outline-none focus-visible:drop-shadow-[0_0_3px_var(--ring)]">
            <path d={slice.path} fill={slice.colorHex} fillRule="evenodd" stroke="var(--card)" strokeWidth={slices.length === 1 ? 0 : 2.5} strokeLinejoin="round" opacity={active && active.categorySlug !== slice.categorySlug ? 0.3 : 1} className="transition-opacity duration-200 motion-reduce:transition-none" />
          </g>)}
        </g>
        <g aria-hidden="true" className="pointer-events-none">
          {callouts.map((item) => <g key={item.categorySlug} opacity={active && active.categorySlug !== item.categorySlug ? 0.4 : 1} className="transition-opacity motion-reduce:transition-none">
            <path d={`M${item.anchor.x} ${item.anchor.y} L${item.right ? 253 : 67} ${item.labelY} L${item.right ? 270 : 50} ${item.labelY}`} fill="none" stroke={item.colorHex} strokeWidth="1.5" strokeLinecap="round" />
            <circle cx={item.right ? 270 : 50} cy={item.labelY} r="11" fill={item.colorHex} />
            <foreignObject x={(item.right ? 270 : 50) - 7} y={item.labelY - 7} width="14" height="14"><CategoryGlyph categorySlug={item.categorySlug} className="size-3.5 text-white" /></foreignObject>
            <text x={item.right ? 285 : 35} y={item.labelY + 4} textAnchor={item.right ? "start" : "end"} fill="var(--foreground)" fontSize="13" fontWeight="600">{percentage(item.percent)}</text>
          </g>)}
        </g>
      </svg>
      <div className="pointer-events-none absolute top-1/2 left-1/2 flex w-24 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 text-center" aria-live="polite">
        <span className="money-tabular text-[1.75rem] leading-none font-bold tracking-tight text-foreground">{active ? percentage(active.percent) : expenseCount}</span>
        <span className="max-w-full text-xs leading-4 text-muted-foreground">{active ? active.label : en ? "expenses" : "khoản chi"}</span>
      </div>
    </div>
    <div className="min-w-0 divide-y divide-hairline">
      {data.map((item) => <Link key={item.categorySlug} prefetch href={`/s/${encodeURIComponent(spaceId)}/expenses${item.isAggregatedRest ? "" : `?category=${encodeURIComponent(item.categorySlug)}`}`} onPointerEnter={() => setSelected(item.categorySlug)} onPointerLeave={() => setSelected(null)} onFocus={() => setSelected(item.categorySlug)} onBlur={() => setSelected(null)} className={cn("group grid min-h-20 grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-3 rounded-xl py-3 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", active?.categorySlug === item.categorySlug && "bg-muted/40")}>
        <span className="flex size-9 items-center justify-center rounded-full text-white" style={{ backgroundColor: item.colorHex }}><CategoryGlyph categorySlug={item.categorySlug} className="size-[18px]" /></span>
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="min-w-0 flex-1 text-sm leading-5 font-medium text-foreground">{item.label}</span>
            <MoneyDisplay minor={item.amountHomeMinor} currencyCode={currencyCode} variant="subtle" className="ml-auto max-w-full justify-end text-right font-semibold text-foreground" />
          </div>
          <div className="flex items-center gap-3"><span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className="block h-full origin-left rounded-full" style={{ width: `${Math.min(100, Math.max(0, Number(item.percent)))}%`, backgroundColor: item.colorHex }} /></span><span className="money-tabular shrink-0 text-xs text-muted-foreground">{percentage(item.percent)}</span></div>
        </div>
      </Link>)}
    </div>
  </div>;
}
