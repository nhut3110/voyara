"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  BarChart3,
  Compass,
  Globe,
  LayoutDashboard,
  Monitor,
  Moon,
  Plus,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  setLocaleCookie,
  useAppLocale,
  useAppTranslations,
} from "@/i18n/client";
import { cn } from "@/lib/utils";

export function CommandCenter({
  spaceId,
  canWrite = false,
  compact = false,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  hideTrigger = false,
  className,
}: {
  spaceId?: string;
  canWrite?: boolean;
  compact?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  className?: string;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = React.useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === "function" ? next(open) : next;
      if (controlledOnOpenChange) controlledOnOpenChange(resolved);
      else setUncontrolledOpen(resolved);
    },
    [controlledOnOpenChange, open]
  );
  const router = useRouter();
  const { setTheme } = useTheme();
  const locale = useAppLocale();
  const tNav = useAppTranslations("nav");
  const tCommon = useAppTranslations("common");

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setOpen]);

  const runAction = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const base = spaceId ? `/s/${encodeURIComponent(spaceId)}` : null;

  return (
    <>
      {!hideTrigger && (
        <Button
          type="button"
          variant="ghost"
          size={compact ? "icon" : "sm"}
          onClick={() => setOpen(true)}
          aria-label={tNav("commandTrigger")}
          className={cn(
            compact
              ? "size-10 rounded-full text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
              : "liquid-pill flex h-10 w-full items-center justify-between gap-2 rounded-2xl px-3 text-xs text-muted-foreground hover:text-foreground",
            className
          )}
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="size-4 shrink-0" aria-hidden="true" />
            {!compact && <span className="truncate">{tNav("commandTrigger")}</span>}
          </span>
          {!compact && (
            <kbd className="font-code rounded-md border border-hairline bg-background/70 px-1.5 py-0.5 text-[11px] text-muted-foreground">
              ⌘K
            </kbd>
          )}
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="liquid-glass max-w-lg gap-0 overflow-hidden p-0">
          <DialogTitle className="visually-hidden">
            {tNav("commandTrigger")}
          </DialogTitle>
          <Command className="bg-transparent">
            <CommandInput placeholder={tNav("commandPlaceholder")} />
            <CommandList className="max-h-80 p-2">
              <CommandEmpty>{tNav("commandEmpty")}</CommandEmpty>

              {base && canWrite && (
                <CommandGroup heading={tNav("groupQuick")}>
                  <CommandItem
                    onSelect={() => runAction(() => router.push(`${base}/expenses/new`))}
                  >
                    <Plus className="size-4 text-primary" aria-hidden="true" />
                    <span>{tNav("addExpense")}</span>
                  </CommandItem>
                  <CommandItem
                    onSelect={() => runAction(() => router.push(`${base}/assistant`))}
                  >
                    <Sparkles className="size-4 text-primary" aria-hidden="true" />
                    <span>{tNav("assistant")}</span>
                  </CommandItem>
                </CommandGroup>
              )}

              <CommandGroup heading={tNav("groupNavigate")}>
                {base && (
                  <>
                    <CommandItem
                      onSelect={() => runAction(() => router.push(`${base}/overview`))}
                    >
                      <LayoutDashboard className="size-4" aria-hidden="true" />
                      <span>{tNav("overview")}</span>
                    </CommandItem>
                    <CommandItem
                      onSelect={() => runAction(() => router.push(`${base}/expenses`))}
                    >
                      <ReceiptText className="size-4" aria-hidden="true" />
                      <span>{tNav("expenses")}</span>
                    </CommandItem>
                    <CommandItem
                      onSelect={() => runAction(() => router.push(`${base}/analytics`))}
                    >
                      <BarChart3 className="size-4" aria-hidden="true" />
                      <span>{tNav("analytics")}</span>
                    </CommandItem>
                    <CommandItem
                      onSelect={() => runAction(() => router.push(`${base}/settings`))}
                    >
                      <Settings className="size-4" aria-hidden="true" />
                      <span>{tNav("settings")}</span>
                    </CommandItem>
                  </>
                )}
                <CommandItem
                  onSelect={() => runAction(() => router.push("/spaces"))}
                >
                  <Compass className="size-4" aria-hidden="true" />
                  <span>{tNav("openSpaces")}</span>
                </CommandItem>
                <CommandItem
                  onSelect={() =>
                    runAction(() => router.push("/account/security"))
                  }
                >
                  <ShieldCheck className="size-4" aria-hidden="true" />
                  <span>{tNav("security")}</span>
                </CommandItem>
              </CommandGroup>

              <CommandGroup heading={tNav("groupPreferences")}>
                <CommandItem onSelect={() => runAction(() => setTheme("light"))}>
                  <Sun className="size-4" aria-hidden="true" />
                  <span>
                    {tCommon("themeLabel")}: {tCommon("themeLight")}
                  </span>
                </CommandItem>
                <CommandItem onSelect={() => runAction(() => setTheme("dark"))}>
                  <Moon className="size-4" aria-hidden="true" />
                  <span>
                    {tCommon("themeLabel")}: {tCommon("themeDark")}
                  </span>
                </CommandItem>
                <CommandItem
                  onSelect={() => runAction(() => setTheme("system"))}
                >
                  <Monitor className="size-4" aria-hidden="true" />
                  <span>
                    {tCommon("themeLabel")}: {tCommon("themeSystem")}
                  </span>
                </CommandItem>
                <CommandItem
                  onSelect={() =>
                    runAction(() => {
                      const next = locale === "vi" ? "en" : "vi";
                      setLocaleCookie(next);
                      router.refresh();
                    })
                  }
                >
                  <Globe className="size-4" aria-hidden="true" />
                  <span>
                    {tCommon("localeLabel")}:{" "}
                    {locale === "vi" ? "English" : "Tiếng Việt"}
                  </span>
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
