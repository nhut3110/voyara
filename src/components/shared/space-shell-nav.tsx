"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ReceiptText,
  BarChart3,
  Sparkles,
  Settings,
  Plus,
  ChevronLeft,
  ShieldCheck,
  Share2,
  MoreHorizontal,
  Search,
  Sun,
  Moon,
  Monitor,
  Globe,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { ShareSpaceSheet } from "@/components/shared/share-space-sheet";
import { CommandCenter } from "@/components/shared/command-center";
import {
  LocaleSwitcher,
  ThemeToggle,
} from "@/components/shared/theme-locale-controls";
import {
  setLocaleCookie,
  useAppLocale,
  useAppTranslations,
} from "@/i18n/client";
import { cn } from "@/lib/utils";

interface SpaceNavProps {
  spaceId: string;
  spaceName: string;
  role: "owner" | "editor" | "viewer";
  status: "active" | "archived";
}

export function DesktopSpaceSidebar({
  spaceId,
  spaceName,
  role,
  status,
}: SpaceNavProps) {
  const pathname = usePathname();
  const tNav = useAppTranslations("nav");
  const tCommon = useAppTranslations("common");
  const base = `/s/${encodeURIComponent(spaceId)}`;
  const canWrite = role !== "viewer" && status === "active";

  const items = [
    { href: `${base}/overview`, label: tNav("overview"), icon: LayoutDashboard },
    { href: `${base}/expenses`, label: tNav("expenses"), icon: ReceiptText },
    { href: `${base}/analytics`, label: tNav("analytics"), icon: BarChart3 },
    { href: `${base}/assistant`, label: tNav("assistant"), icon: Sparkles },
    { href: `${base}/settings`, label: tNav("settings"), icon: Settings },
  ];

  const roleLabel =
    role === "owner"
      ? tCommon("roleOwner")
      : role === "editor"
        ? tCommon("roleEditor")
        : tCommon("roleViewer");

  return (
    <aside
      aria-label={tNav("groupNavigate")}
      className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:p-4"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between px-1.5 pt-1">
          <VoyaraLogo href="/spaces" size="sm" />
          <div className="flex items-center gap-0.5">
            <LocaleSwitcher compact />
            <ThemeToggle />
          </div>
        </div>

        {/* Liquid Glass Trip Pass Switcher */}
        <div className="liquid-card liquid-interactive flex flex-col gap-2 rounded-2xl p-3.5">
          <Link
            href="/spaces"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
            <span>{tNav("allTrips")}</span>
          </Link>
          <p className="truncate text-sm font-semibold tracking-tight text-foreground">
            {spaceName}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="text-[11px]">
              {roleLabel}
            </Badge>
            {status === "archived" && (
              <Badge variant="outline" className="text-[11px]">
                {tCommon("archived")}
              </Badge>
            )}
          </div>
        </div>

        <CommandCenter spaceId={spaceId} canWrite={canWrite} />

        {canWrite && (
          <Button asChild className="w-full gap-2 rounded-2xl">
            <Link href={`${base}/expenses/new`}>
              <Plus className="size-4" aria-hidden="true" />
              <span>{tNav("addExpense")}</span>
            </Link>
          </Button>
        )}

        <nav aria-label={tNav("groupNavigate")} className="flex flex-col gap-1">
          {items.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-3 rounded-2xl px-3.5 py-2 text-sm font-medium transition-all duration-150",
                  active
                    ? "liquid-pill text-foreground font-semibold"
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

export function SpaceTopHeader({
  spaceId,
  spaceName,
  role,
  status,
}: SpaceNavProps) {
  const router = useRouter();
  const { setTheme } = useTheme();
  const locale = useAppLocale();
  const tNav = useAppTranslations("nav");
  const tCommon = useAppTranslations("common");
  const canWrite = role !== "viewer" && status === "active";
  const canShare = role === "owner" && status === "active";

  const [cmdOpen, setCmdOpen] = React.useState(false);
  const [shareOpen, setShareOpen] = React.useState(false);

  return (
    <header className="pt-safe liquid-bar sticky top-0 z-20 flex min-h-14 shrink-0 items-center gap-2 px-3 sm:px-6 lg:rounded-t-3xl lg:px-8">
      <Button
        asChild
        variant="ghost"
        size="icon"
        className="size-9 shrink-0 rounded-full lg:hidden"
      >
        <Link href="/spaces" aria-label={tNav("allTrips")}>
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Link>
      </Button>

      {/* Priority Trip Title — wide breathing room on mobile */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          className="truncate text-base font-bold tracking-tight text-foreground"
          title={spaceName}
        >
          {spaceName}
        </span>
        {status === "archived" && (
          <Badge variant="outline" className="shrink-0 text-xs">
            {tCommon("readOnly")}
          </Badge>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {/* Desktop Share Trigger */}
        {canShare && (
          <div className="hidden lg:block">
            <ShareSpaceSheet
              spaceId={spaceId}
              spaceName={spaceName}
              trigger={
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 rounded-full px-3"
                >
                  <Share2 className="size-4" aria-hidden="true" />
                  <span>{tNav("share")}</span>
                </Button>
              }
            />
          </div>
        )}

        {/* Mobile Primary Action: + Add Expense */}
        {canWrite && (
          <Button
            asChild
            size="icon"
            className="size-9 rounded-full shadow-md lg:hidden"
          >
            <Link
              href={`/s/${encodeURIComponent(spaceId)}/expenses/new`}
              aria-label={tNav("addExpense")}
            >
              <Plus className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        )}

        {/* Mobile Secondary Overflow Menu — keeps header clean & uncluttered */}
        <div className="lg:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="More options"
                className="size-9 rounded-full"
              >
                <MoreHorizontal className="size-5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {canShare && (
                <DropdownMenuItem onSelect={() => setShareOpen(true)}>
                  <Share2 className="size-4 text-primary" aria-hidden="true" />
                  <span>{tNav("share")}</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setCmdOpen(true)}>
                <Search className="size-4" aria-hidden="true" />
                <span>{tNav("commandTrigger")}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{tCommon("themeLabel")}</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => setTheme("light")}>
                <Sun className="size-4" aria-hidden="true" />
                <span>{tCommon("themeLight")}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setTheme("dark")}>
                <Moon className="size-4" aria-hidden="true" />
                <span>{tCommon("themeDark")}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setTheme("system")}>
                <Monitor className="size-4" aria-hidden="true" />
                <span>{tCommon("themeSystem")}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{tCommon("localeLabel")}</DropdownMenuLabel>
              <DropdownMenuItem
                onSelect={() => {
                  setLocaleCookie(locale === "vi" ? "en" : "vi");
                  router.refresh();
                }}
              >
                <Globe className="size-4" aria-hidden="true" />
                <span>
                  {locale === "vi" ? "Switch to English" : "Chuyển sang Tiếng Việt"}
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <CommandCenter
            spaceId={spaceId}
            canWrite={canWrite}
            open={cmdOpen}
            onOpenChange={setCmdOpen}
            hideTrigger
          />
          {canShare && (
            <ShareSpaceSheet
              spaceId={spaceId}
              spaceName={spaceName}
              open={shareOpen}
              onOpenChange={setShareOpen}
            />
          )}
        </div>
      </div>
    </header>
  );
}

export function MobileBottomNav({ spaceId }: { spaceId: string }) {
  const pathname = usePathname();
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
      <div className="liquid-glass liquid-interactive pointer-events-auto grid w-full max-w-md grid-cols-5 gap-1 rounded-full p-1.5">
        {items.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-xs leading-4 transition-all duration-200 ease-[var(--ease-spring)] active:scale-[0.94]",
                active
                  ? "liquid-pill font-semibold text-foreground"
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
