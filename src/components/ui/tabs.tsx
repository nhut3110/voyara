"use client";

import * as React from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { DESIGN_TOKENS } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";

gsap.registerPlugin(useGSAP);
const Tabs = TabsPrimitive.Root;
const IndicatorReady = React.createContext(false);

const TabsList = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, children, ...props }, forwardedRef) => {
  const listRef = React.useRef<HTMLDivElement>(null);
  const indicatorRef = React.useRef<HTMLSpanElement>(null);
  const [ready, setReady] = React.useState(false);
  React.useImperativeHandle(forwardedRef, () => listRef.current!);

  useGSAP(() => {
    const list = listRef.current;
    const indicator = indicatorRef.current;
    if (!list || !indicator || typeof ResizeObserver === "undefined" || typeof window.matchMedia !== "function") return;
    let initialized = false;
    let frame = 0;
    const media = gsap.matchMedia();
    media.add({ reduced: "(prefers-reduced-motion: reduce)", normal: "(prefers-reduced-motion: no-preference)" }, (context) => {
      initialized = false;
      const align = context.add("align", () => {
        const active = list.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
        if (!active) { gsap.set(indicator, { autoAlpha: 0 }); initialized = false; return; }
        // Read geometry together; only the absolute indicator receives writes.
        const parent = list.getBoundingClientRect();
        const target = active.getBoundingClientRect();
        if (!target.width || !target.height) return;
        const current = indicator.getBoundingClientRect();
        const x = target.left - parent.left + list.scrollLeft - list.clientLeft;
        const y = target.top - parent.top + list.scrollTop - list.clientTop;
        gsap.killTweensOf(indicator);
        if (initialized && !context.conditions?.reduced) {
          gsap.set(indicator, { width: target.width, height: target.height,
            x: current.left - parent.left + list.scrollLeft - list.clientLeft,
            y: current.top - parent.top + list.scrollTop - list.clientTop,
            scaleX: current.width / target.width, scaleY: current.height / target.height });
          gsap.to(indicator, { x, y, scaleX: 1, scaleY: 1, duration: DESIGN_TOKENS.motion.selectionMs / 1000, ease: "power3.out", overwrite: true });
        } else gsap.set(indicator, { width: target.width, height: target.height, x, y, scaleX: 1, scaleY: 1, autoAlpha: 1 });
        initialized = true;
        setReady(true);
      });
      const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { align(); }); };
      const mutation = new MutationObserver(schedule);
      mutation.observe(list, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state", "disabled"] });
      const resize = new ResizeObserver(schedule);
      resize.observe(list);
      list.querySelectorAll('[role="tab"]').forEach((tab) => resize.observe(tab));
      schedule();
      return () => { cancelAnimationFrame(frame); mutation.disconnect(); resize.disconnect(); };
    });
    return () => media.revert();
  }, { scope: listRef });

  return <TabsPrimitive.List ref={listRef} className={cn(
    "no-scrollbar relative isolate inline-flex max-w-full min-h-12 items-center justify-start gap-1 overflow-x-auto rounded-full border border-hairline bg-muted/75 p-1 text-muted-foreground",
    className
  )} {...props}>
    <span ref={indicatorRef} data-tab-indicator aria-hidden="true" className="pointer-events-none absolute top-0 left-0 invisible origin-top-left rounded-[inherit] will-change-transform"><span className="liquid-pill block size-full rounded-[inherit]" /></span>
    <IndicatorReady.Provider value={ready}>{children}</IndicatorReady.Provider>
  </TabsPrimitive.List>;
});
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => {
  const ready = React.useContext(IndicatorReady);
  return <TabsPrimitive.Trigger ref={ref} className={cn(
    "relative z-10 inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-foreground motion-reduce:transition-none",
    !ready && "data-[state=active]:bg-card data-[state=active]:shadow-[var(--glass-highlight)]", className
  )} {...props} />;
});
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content ref={ref} className={cn("animate-fade-in mt-4 outline-none motion-reduce:animate-none", className)} {...props} />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;
export { Tabs, TabsList, TabsTrigger, TabsContent };
