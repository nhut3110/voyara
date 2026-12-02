"use client";
import * as React from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Bencho One-time Code (MIT), adapted: one real field/six visual cells.
 * Real server verification replaces the original Accept/Reject demo timer.
 */
export function PinCodeInput({
  value,
  onValueChange,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: string;
  onValueChange: (value: string) => void;
}) {
  const [focused, setFocused] = React.useState(false);
  return (
    <div className={cn("relative w-full max-w-80", className)}>
      <div
        className="pointer-events-none grid grid-cols-6 gap-2"
        aria-hidden="true"
      >
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            className={cn(
              "flex h-14 min-w-0 items-center justify-center rounded-xl border bg-muted/50 text-xl transition-[background-color,border-color,transform] duration-200 motion-reduce:transition-none",
              focused && i === Math.min(value.length, 5)
                ? "border-ring bg-card ring-1 ring-ring/20"
                : "border-border",
              value[i] && "scale-[0.97] bg-secondary",
              props["aria-invalid"] && "border-destructive",
            )}
          >
            {value[i] ? (
              <span className="size-2.5 rounded-full bg-foreground" />
            ) : focused && i === value.length ? (
              <span className="h-5 w-px animate-pulse bg-primary motion-reduce:animate-none" />
            ) : null}
          </span>
        ))}
      </div>
      <Input
        {...props}
        type="password"
        value={value}
        inputMode="numeric"
        pattern="[0-9]{6}"
        maxLength={6}
        autoComplete="off"
        onChange={(e) =>
          onValueChange(e.target.value.replace(/\D/g, "").slice(0, 6))
        }
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        className="absolute inset-0 h-full w-full cursor-text opacity-0"
      />
    </div>
  );
}
