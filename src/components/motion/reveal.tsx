"use client";

import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

/** Composed page entrances only. Content remains visible without JavaScript. */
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
        const parts = root.current?.querySelectorAll("[data-reveal]");
        if (parts?.length)
          gsap.from(parts, {
            y: 8,
            opacity: 0,
            duration: 0.24,
            stagger: 0.045,
            ease: "power2.out",
            clearProps: "transform,opacity",
          });
      });
      return () => media.revert();
    },
    { scope: root },
  );
  return (
    <div ref={root} className={className}>
      {children}
    </div>
  );
}
