"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Globe, Monitor, Moon, Sun, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  setLocaleCookie,
  useAppLocale,
  useAppTranslations,
} from "@/i18n/client";
import type { AppLocale } from "@/i18n/config";
import { cn } from "@/lib/utils";

const emptySubscribe = () => () => {};

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const t = useAppTranslations("common");
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("themeLabel")}
          className={cn(
            "size-10 rounded-full text-muted-foreground hover:bg-secondary/80 hover:text-foreground",
            className
          )}
        >
          {isDark ? (
            <Moon className="size-4" aria-hidden="true" />
          ) : (
            <Sun className="size-4" aria-hidden="true" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuLabel className="text-xs text-muted-foreground">
          {t("themeLabel")}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => setTheme("light")}
          className="flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <Sun className="size-4" aria-hidden="true" />
            {t("themeLight")}
          </span>
          {mounted && theme === "light" && (
            <Check className="size-3.5 text-primary" aria-hidden="true" />
          )}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme("dark")}
          className="flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <Moon className="size-4" aria-hidden="true" />
            {t("themeDark")}
          </span>
          {mounted && theme === "dark" && (
            <Check className="size-3.5 text-primary" aria-hidden="true" />
          )}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme("system")}
          className="flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <Monitor className="size-4" aria-hidden="true" />
            {t("themeSystem")}
          </span>
          {mounted && (theme === "system" || !theme) && (
            <Check className="size-3.5 text-primary" aria-hidden="true" />
          )}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function LocaleSwitcher({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const locale = useAppLocale();
  const t = useAppTranslations("common");
  const [, startTransition] = React.useTransition();

  const handleSelect = (next: AppLocale) => {
    if (next === locale) return;
    setLocaleCookie(next);
    startTransition(() => {
      router.refresh();
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={compact ? "icon" : "sm"}
          aria-label={t("localeLabel")}
          className={cn(
            "rounded-full text-muted-foreground hover:bg-secondary/80 hover:text-foreground",
            compact ? "size-10" : "min-h-10 gap-1.5 px-3 font-code text-xs uppercase",
            className
          )}
        >
          <Globe className="size-4" aria-hidden="true" />
          {!compact && <span>{locale}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuLabel className="text-xs text-muted-foreground">
          {t("localeLabel")}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => handleSelect("vi")}
          className="flex items-center justify-between gap-2"
        >
          <span>{t("localeVi")}</span>
          {locale === "vi" && (
            <Check className="size-3.5 text-primary" aria-hidden="true" />
          )}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => handleSelect("en")}
          className="flex items-center justify-between gap-2"
        >
          <span>{t("localeEn")}</span>
          {locale === "en" && (
            <Check className="size-3.5 text-primary" aria-hidden="true" />
          )}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
