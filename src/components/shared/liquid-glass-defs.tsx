"use client";

import * as React from "react";

/**
 * Web optical approximation of Liquid Glass:
 * 1) Hidden SVG lens displacement filter (`#voyara-liquid-lens`) for refractive `backdrop-filter` where supported.
 * 2) Zero-rerender RAF pointer sheen (`--lg-x`, `--lg-y`) on fine-pointer desktops when not in `lite` / reduced-motion mode.
 */
export function LiquidGlassDefs() {
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (document.documentElement.dataset.perf === "lite") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(pointer: fine)").matches) return;

    let rafId = 0;
    const handleMove = (e: PointerEvent) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
        ".liquid-interactive"
      );
      if (!target) return;
      if (rafId) cancelAnimationFrame(rafId);
      const clientX = e.clientX;
      const clientY = e.clientY;
      rafId = requestAnimationFrame(() => {
        const rect = target.getBoundingClientRect();
        const x = ((clientX - rect.left) / Math.max(rect.width, 1)) * 100;
        const y = ((clientY - rect.top) / Math.max(rect.height, 1)) * 100;
        target.style.setProperty("--lg-x", `${x.toFixed(1)}%`);
        target.style.setProperty("--lg-y", `${y.toFixed(1)}%`);
      });
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", handleMove);
    };
  }, []);

  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none fixed top-0 left-0 h-0 w-0 opacity-0"
    >
      <defs>
        <filter
          id="voyara-liquid-lens"
          x="-10%"
          y="-10%"
          width="120%"
          height="120%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.012 0.018"
            numOctaves={2}
            seed={7}
            result="noise"
          />
          <feGaussianBlur in="noise" stdDeviation="2.5" result="smoothNoise" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="smoothNoise"
            scale={7}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}
