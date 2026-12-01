import * as React from "react";
import { formatMinorAmount } from "@/lib/money";
import { cn } from "@/lib/utils";

interface MoneyDisplayProps {
  minor: string | bigint | number;
  currencyCode: string;
  variant?: "hero" | "row" | "subtle" | "inline";
  className?: string;
  prefix?: string;
}

export function MoneyDisplay({
  minor,
  currencyCode,
  variant = "row",
  className,
  prefix,
}: MoneyDisplayProps) {
  let formatted = "";
  try {
    formatted = formatMinorAmount(String(minor), currencyCode, "vi-VN");
  } catch {
    formatted = `${String(minor)} ${currencyCode}`;
  }

  const lastSpace = formatted.lastIndexOf(" ");
  const numericPart =
    lastSpace > 0 ? formatted.slice(0, lastSpace) : formatted;
  const codePart =
    lastSpace > 0 ? formatted.slice(lastSpace + 1) : currencyCode.toUpperCase();

  return (
    <span
      className={cn(
        "money-tabular inline-flex flex-wrap items-baseline gap-x-1.5 whitespace-normal break-words",
        variant === "hero" &&
          "text-[2rem] leading-10 font-bold tracking-tight text-foreground md:text-[2.5rem] md:leading-[3rem]",
        variant === "row" && "text-base leading-6 font-semibold text-foreground",
        variant === "subtle" &&
          "text-sm leading-5 font-medium text-muted-foreground",
        variant === "inline" && "font-semibold",
        className
      )}
    >
      {prefix && <span>{prefix}</span>}
      <span>{numericPart}</span>
      <span
        className={cn(
          "font-code font-medium",
          variant === "hero"
            ? "text-base md:text-lg text-muted-foreground"
            : "text-[0.8em] opacity-85"
        )}
      >
        {codePart}
      </span>
    </span>
  );
}
