import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) => {
    return (
      <input
        type={type}
        ref={ref}
        className={cn(
          "flex h-11 lg:h-10 min-h-11 lg:min-h-10 w-full min-w-0 rounded-xl border border-border bg-card/90 px-3.5 py-2 text-base lg:text-sm leading-6 text-foreground shadow-[0_1px_2px_rgb(11_21_32/0.02)] transition-[border-color,box-shadow,background-color] duration-[140ms] placeholder:text-muted-foreground/75 hover:border-input focus-visible:border-ring focus-visible:bg-card disabled:cursor-not-allowed disabled:bg-muted/70 disabled:opacity-60 aria-[invalid=true]:border-destructive",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
