"use client";

import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

/**
 * GPU-friendly composed page/section entrance.
 * Automatically shortens on low-power devices (`data-perf="lite"`) and skips under `prefers-reduced-motion`.
 */
export function Reveal({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const media = gsap.matchMedia();
      media.add("(prefers-reduced-motion: no-preference)", () => {
        const isLite = document.documentElement.dataset.perf === "lite";
        const parts = root.current?.querySelectorAll("[data-reveal]");
        if (parts?.length) {
          gsap.from(parts, {
            y: isLite ? 4 : 10,
            opacity: 0,
            duration: isLite ? 0.16 : 0.32,
            stagger: isLite ? 0.02 : 0.05,
            ease: "power3.out",
            force3D: true,
            clearProps: "transform,opacity,willChange",
          });
        }
      });
      return () => media.revert();
    },
    { scope: root }
  );
  return (
    <div ref={root} className={className}>
      {children}
    </div>
  );
}
