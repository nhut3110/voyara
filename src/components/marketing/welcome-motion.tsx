"use client";

import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

/** Scroll effects stay local to the welcome page, including on locale refresh. */
export function WelcomeMotion({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();

    media.add("(prefers-reduced-motion: no-preference)", () => {
      const lite = document.documentElement.dataset.perf === "lite";
      const elements = root.current?.querySelectorAll<HTMLElement>("[data-scroll-reveal]");

      elements?.forEach((element) => {
        // A separate trigger for each text/visual: a tall mobile section must not
        // finish its illustration entrance before that illustration is visible.
        const entrance = gsap.timeline({
          scrollTrigger: {
            trigger: element,
            start: "top 90%",
            toggleActions: "play none none none",
            once: true,
          },
        });
        entrance.from(element, {
          y: lite ? 12 : 32,
          opacity: 0,
          duration: lite ? 0.28 : 0.65,
          ease: "power3.out",
          clearProps: "transform,opacity",
        });
        const items = element.querySelectorAll("[data-art-item]");
        if (items.length && !lite) {
          entrance.from(items, {
            y: 16,
            opacity: 0,
            duration: 0.45,
            stagger: 0.09,
            ease: "power2.out",
            clearProps: "transform,opacity",
          }, 0.12);
        }
      });

      const journey = root.current?.querySelector<HTMLElement>("[data-journey]");
      const sky = root.current?.querySelector<HTMLElement>("[data-footer-sky]");
      const skyObserver = sky ? new IntersectionObserver(([entry]) => {
        sky.dataset.skyActive = String(entry?.isIntersecting ?? false);
      }) : null;
      if (sky) skyObserver?.observe(sky);
      const progress = root.current?.querySelector<HTMLElement>("[data-journey-progress]");
      if (journey && progress) {
        gsap.fromTo(progress, { scaleY: 0 }, {
          scaleY: 1,
          transformOrigin: "top center",
          ease: "none",
          scrollTrigger: {
            trigger: journey,
            start: "top 60%",
            end: "bottom 60%",
            scrub: lite ? true : 0.35,
          },
        });
      }

      root.current?.querySelectorAll<HTMLElement>("[data-welcome-step]").forEach((step) => {
        ScrollTrigger.create({
          trigger: step,
          start: "top 60%",
          end: "bottom 60%",
          onToggle: ({ isActive }) => {
            step.dataset.stepActive = String(isActive);
          },
        });
      });

      // Refresh after lazy artwork changes its intrinsic layout, without polling.
      const refresh = () => ScrollTrigger.refresh();
      const images = root.current?.querySelectorAll("img");
      images?.forEach(image => image.addEventListener("load", refresh));
      document.fonts.ready.then(() => {
        if (root.current) ScrollTrigger.refresh();
      });
      return () => {
        skyObserver?.disconnect();
        if (sky) delete sky.dataset.skyActive;
        images?.forEach(image => image.removeEventListener("load", refresh));
        root.current?.querySelectorAll<HTMLElement>("[data-welcome-step]").forEach(step => {
          delete step.dataset.stepActive;
        });
      };
    });

    return () => media.revert();
  }, { scope: root });

  return <div ref={root}>{children}</div>;
}
