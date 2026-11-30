import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

interface VoyaraLogoProps {
  href?: string;
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}

const SIZE_PX = {
  sm: 36,
  md: 44,
  lg: 56,
} as const;

export function VoyaraLogo({
  href,
  size = "md",
  showWordmark = true,
  subtitle,
  className,
}: VoyaraLogoProps) {
  const px = SIZE_PX[size];
  const inner = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <img
        src="/brand/voyara-logo.svg"
        alt={showWordmark ? "" : "Voyara"}
        width={px}
        height={px}
        className="shrink-0 object-contain select-none"
      />
      {showWordmark && (
        <span className="flex flex-col leading-tight">
          <span className="text-lg font-bold tracking-tight text-foreground">
            Voyara
          </span>
          {subtitle && (
            <span className="text-xs font-normal text-muted-foreground">
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );

  if (href) {
    return (
      <Link
        href={href}
        aria-label={showWordmark ? undefined : "Voyara — Trang chủ"}
        className="inline-flex min-h-11 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {inner}
      </Link>
    );
  }

  return inner;
}
