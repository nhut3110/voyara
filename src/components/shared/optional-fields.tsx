"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

export function OptionalFields({
  title,
  summary,
  icon,
  children,
  defaultOpen = false,
  open,
  onOpenChange,
  className,
}: {
  title: string;
  summary?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}) {
  return (
    <Collapsible
      defaultOpen={open === undefined ? defaultOpen : undefined}
      open={open}
      onOpenChange={onOpenChange}
      className={cn("liquid-card rounded-2xl", className)}
    >
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="group min-h-11 w-full justify-between gap-3 rounded-2xl px-4 py-2.5 text-left text-sm font-medium hover:bg-secondary/45 active:scale-100"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            {icon && (
              <span className="shrink-0 text-primary" aria-hidden="true">
                {icon}
              </span>
            )}
            <span className="truncate font-medium text-foreground">{title}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {summary && (
              <span className="max-w-[10rem] truncate text-xs font-normal text-muted-foreground sm:max-w-[15rem]">
                {summary}
              </span>
            )}
            <ChevronDown
              className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </span>
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="collapsible-content overflow-hidden">
        <div className="space-y-4 border-t border-hairline px-4 py-4">
          {children}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
