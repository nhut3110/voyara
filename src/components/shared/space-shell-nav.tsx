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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { ShareSpaceSheet } from "@/components/shared/share-space-sheet";
import { cn } from "@/lib/utils";

interface SpaceNavProps {
  spaceId: string;
  spaceName: string;
  role: "owner" | "editor" | "viewer";
  status: "active" | "archived";
}

function getSpaceNavItems(spaceId: string) {
  const base = `/s/${encodeURIComponent(spaceId)}`;
  return [
    {
      href: `${base}/overview`,
      label: "Tổng quan",
      icon: LayoutDashboard,
    },
    {
      href: `${base}/expenses`,
      label: "Khoản chi",
      icon: ReceiptText,
    },
    {
      href: `${base}/analytics`,
      label: "Thống kê",
      icon: BarChart3,
    },
    {
      href: `${base}/assistant`,
      label: "Trợ lý",
      icon: Sparkles,
    },
  ];
}

export function DesktopSpaceSidebar({
  spaceId,
  spaceName,
  role,
  status,
}: SpaceNavProps) {
  const pathname = usePathname();
  const items = getSpaceNavItems(spaceId);
  const settingsHref = `/s/${encodeURIComponent(spaceId)}/settings`;
  const canWrite = role !== "viewer" && status === "active";

  return (
    <aside
      aria-label="Điều hướng chuyến đi"
      className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-border lg:bg-card lg:p-5"
    >
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <VoyaraLogo href="/spaces" size="sm" subtitle="Sổ chi tiêu du lịch" />
        </div>

        <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-background p-3.5">
          <Link
            href="/spaces"
            className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
            <span>Tất cả chuyến đi</span>
          </Link>
          <span className="truncate text-base font-semibold text-foreground">
            {spaceName}
          </span>
          <div className="flex items-center gap-1.5">
            <Badge variant="secondary">
              {role === "owner"
                ? "Chủ sở hữu"
                : role === "editor"
                  ? "Chỉnh sửa"
                  : "Chỉ xem"}
            </Badge>
            {status === "archived" && (
              <Badge variant="outline">Lưu trữ</Badge>
            )}
          </div>
        </div>

        {canWrite && (
          <Button asChild className="min-h-11 w-full gap-2">
            <Link href={`/s/${encodeURIComponent(spaceId)}/expenses/new`}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Thêm khoản chi</span>
            </Link>
          </Button>
        )}

        <nav aria-label="Các mục trong chuyến đi" className="flex flex-col gap-1">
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
                  "flex min-h-11 items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-secondary hover:text-secondary-foreground"
                )}
              >
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <Link
            href={settingsHref}
            aria-current={pathname === settingsHref ? "page" : undefined}
            className={cn(
              "mt-2 flex min-h-11 items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors",
              pathname === settingsHref
                ? "bg-primary text-primary-foreground"
                : "text-foreground hover:bg-secondary hover:text-secondary-foreground"
            )}
          >
            <Settings className="size-5 shrink-0" aria-hidden="true" />
            <span>Cài đặt chuyến đi</span>
          </Link>
        </nav>
      </div>

      <div className="border-t border-border pt-4">
        <Link
          href="/account/security"
          className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
          <span>Tài khoản & bảo mật</span>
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
  const canWrite = role !== "viewer" && status === "active";

  return (
    <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 py-2.5 backdrop-blur sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-2.5">
        <Link
          href="/spaces"
          aria-label="Quay về danh sách chuyến đi"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-foreground lg:hidden"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Link>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-base font-semibold text-foreground sm:text-lg">
              {spaceName}
            </span>
            {status === "archived" && (
              <Badge variant="outline" className="shrink-0">
                Chỉ đọc
              </Badge>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {role === "owner" && status === "active" && (
          <ShareSpaceSheet spaceId={spaceId} spaceName={spaceName} />
        )}

        {canWrite && (
          <Button
            asChild
            size="sm"
            className="min-h-11 gap-1.5 lg:hidden"
          >
            <Link href={`/s/${encodeURIComponent(spaceId)}/expenses/new`}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Thêm chi</span>
            </Link>
          </Button>
        )}

        <Button
          asChild
          variant="ghost"
          size="icon"
          aria-label="Cài đặt chuyến đi"
          className="size-11 lg:hidden"
        >
          <Link href={`/s/${encodeURIComponent(spaceId)}/settings`}>
            <Settings className="size-5" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </header>
  );
}

export function MobileBottomNav({ spaceId }: { spaceId: string }) {
  const pathname = usePathname();
  const items = getSpaceNavItems(spaceId);

  return (
    <nav
      aria-label="Điều hướng chính trên di động"
      className="bottom-nav-safe fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card lg:hidden"
    >
      <div className="grid grid-cols-4 gap-1 px-2 pt-1.5 pb-1">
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
                "flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors",
                active
                  ? "bg-secondary text-primary font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="size-5 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
