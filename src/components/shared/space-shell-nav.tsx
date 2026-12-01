"use client";

import * as React from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  ReceiptText,
  BarChart3,
  Sparkles,
  Settings,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CommandCenter } from "@/components/shared/command-center";
import { useAppTranslations } from "@/i18n/client";
import { useQueryClient } from "@tanstack/react-query";
import { spaceSectionOptions } from "@/lib/space-section-query";
import { useSpaceNavigation } from "@/components/shared/space-navigation";
import { cn } from "@/lib/utils";

interface SpaceNavProps {
  spaceId: string;
  userId: string;
  spaceName: string;
  role: "owner" | "editor" | "viewer";
  status: "active" | "archived";
}

export function DesktopSpaceSidebar({
  spaceId,
  userId,
  role,
  status,
}: SpaceNavProps) {
  const { activePath, navigate } = useSpaceNavigation();
  const queryClient = useQueryClient();
  const prefetch = (href: string) => void queryClient.prefetchQuery(spaceSectionOptions(userId, spaceId, href.split("/").pop()!));
  const tNav = useAppTranslations("nav");
  const base = `/s/${encodeURIComponent(spaceId)}`;
  const canWrite = role !== "viewer" && status === "active";

  const items = [
    { href: `${base}/overview`, label: tNav("overview"), icon: LayoutDashboard },
    { href: `${base}/expenses`, label: tNav("expenses"), icon: ReceiptText },
    { href: `${base}/analytics`, label: tNav("analytics"), icon: BarChart3 },
    { href: `${base}/assistant`, label: tNav("assistant"), icon: Sparkles },
    { href: `${base}/settings`, label: tNav("settings"), icon: Settings },
  ];

  return (
    <aside
      aria-label={tNav("groupNavigate")}
      className="hidden lg:sticky lg:top-16 lg:flex lg:h-[calc(100dvh-4rem)] lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:p-4"
    >
      <div className="flex flex-col gap-4">
        <CommandCenter spaceId={spaceId} canWrite={canWrite} />

        {canWrite && (
          <Button asChild className="w-full gap-2 rounded-2xl">
            <Link href={`${base}/expenses/new`}>
              <Plus className="size-4" aria-hidden="true" />
              <span>{tNav("addExpense")}</span>
            </Link>
          </Button>
        )}

        <nav aria-label={tNav("groupNavigate")} className="relative flex flex-col gap-1">
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-11 transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none" style={{ transform: `translateY(${Math.max(0, items.findIndex(item => activePath === item.href || activePath.startsWith(`${item.href}/`))) * 48}px)` }}><span className="liquid-pill block size-full rounded-2xl" /></span>
          {items.map((item) => {
            const active =
              activePath === item.href || activePath.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onPointerEnter={() => prefetch(item.href)}
                onFocus={() => prefetch(item.href)}
                onNavigate={(event) => {
                  event.preventDefault();
                  if (activePath === item.href) return;
                  navigate(item.href);
                  window.history.pushState(null, "", item.href);
                }}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative z-10 flex h-11 items-center gap-3 rounded-2xl px-3.5 py-2 text-sm font-medium transition-colors duration-150",
                  active
                    ? "text-foreground font-semibold"
                    : "text-muted-foreground hover:bg-secondary/65 hover:text-foreground"
                )}
              >
                <Icon
                  className={cn("size-4 shrink-0", active && "text-primary")}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-hairline pt-3">
        <Link
          href="/account/security"
          className="flex min-h-10 items-center gap-2.5 rounded-2xl px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary/65 hover:text-foreground"
        >
          <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{tNav("security")}</span>
        </Link>
      </div>
    </aside>
  );
}

export function MobileBottomNav({ spaceId, userId }: { spaceId: string; userId: string }) {
  const { activePath, navigate } = useSpaceNavigation();
  const queryClient = useQueryClient();
  const prefetch = (href: string) => void queryClient.prefetchQuery(spaceSectionOptions(userId, spaceId, href.split("/").pop()!));
  const tNav = useAppTranslations("nav");
  const base = `/s/${encodeURIComponent(spaceId)}`;

  const items = [
    { href: `${base}/overview`, label: tNav("overview"), icon: LayoutDashboard },
    { href: `${base}/expenses`, label: tNav("expenses"), icon: ReceiptText },
    { href: `${base}/analytics`, label: tNav("analytics"), icon: BarChart3 },
    { href: `${base}/assistant`, label: tNav("assistant"), icon: Sparkles },
    { href: `${base}/settings`, label: tNav("settings"), icon: Settings },
  ];

  return (
    <nav
      aria-label={tNav("groupNavigate")}
      className="dock-safe pointer-events-none fixed inset-x-0 z-30 flex justify-center px-3 lg:hidden"
    >
      <div className="liquid-glass liquid-interactive pointer-events-auto relative grid w-full max-w-md grid-cols-5 rounded-full p-1.5">
        <span aria-hidden="true" className="pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none" style={{ width: "calc((100% - 12px) / 5)", transform: `translateX(${Math.max(0, items.findIndex(item => activePath === item.href || activePath.startsWith(`${item.href}/`))) * 100}%)` }}><span className="liquid-pill block size-full rounded-full" /></span>
        {items.map((item) => {
          const active =
            activePath === item.href || activePath.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              onPointerEnter={() => prefetch(item.href)}
              onFocus={() => prefetch(item.href)}
              onNavigate={(event) => {
                  event.preventDefault();
                  if (activePath === item.href) return;
                  navigate(item.href);
                  window.history.pushState(null, "", item.href);
                }}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative z-10 flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-xs leading-4 transition-all duration-200 ease-[var(--ease-spring)] active:scale-[0.94]",
                active
                  ? "font-semibold text-foreground"
                  : "font-medium text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon
                className={cn("size-4 shrink-0", active && "text-primary")}
                strokeWidth={active ? 2.3 : 1.8}
                aria-hidden="true"
              />
              <span className="max-w-full truncate whitespace-nowrap text-[11px] sm:text-xs">
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
