"use client";

import Link from "next/link";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { LocaleSwitcher, ThemeToggle } from "@/components/shared/theme-locale-controls";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SignOutButtonClient } from "@/app/spaces/sign-out-button-client";
import { useAppTranslations } from "@/i18n/client";

export function TripsHeader({ displayName, showAdmin = false }: { displayName: string; showAdmin?: boolean }) {
  const t = useAppTranslations("spaces");
  const nav = useAppTranslations("nav");
  const initials = displayName.trim().split(/\s+/).filter(Boolean).slice(-2).map(part => part[0]).join("").toUpperCase() || "V";

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background pt-safe">
      <nav aria-label={t("navigation")} className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <VoyaraLogo href="/spaces" size="sm" className="[&_img]:rounded-lg dark:[&_img]:bg-foreground" />
        <div className="flex items-center gap-0.5 sm:gap-2">
          <LocaleSwitcher compact />
          <ThemeToggle />
          <span aria-hidden="true" className="mx-1 h-5 border-l border-border" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" aria-label={t("accountMenu")} className="min-h-11 gap-2 rounded-xl px-1.5 sm:px-2">
                <span className="flex size-8 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">{initials}</span>
                <span className="hidden max-w-32 truncate text-sm font-medium sm:inline">{displayName}</span>
                <ChevronDown className="hidden size-4 text-muted-foreground sm:block" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 rounded-xl border-border shadow-card">
              <DropdownMenuLabel className="truncate py-3 text-sm text-foreground">{displayName}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild className="min-h-11 rounded-lg"><Link href="/account/security"><ShieldCheck className="size-4" aria-hidden="true" />{nav("security")}</Link></DropdownMenuItem>
              {showAdmin && <DropdownMenuItem asChild className="min-h-11 rounded-lg"><Link href="/admin" prefetch><ShieldCheck className="size-4" aria-hidden="true" />Quản trị</Link></DropdownMenuItem>}
              <SignOutButtonClient appearance="menu" />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </nav>
    </header>
  );
}
