import * as React from "react";
import { cn } from "@/lib/utils";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={cn(
          "flex min-h-24 w-full rounded-xl border border-border bg-card/90 px-3.5 py-2.5 text-base lg:text-sm text-foreground shadow-[0_1px_2px_rgb(11_21_32/0.02)] transition-[border-color,box-shadow,background-color] duration-[140ms] placeholder:text-muted-foreground/75 hover:border-input focus-visible:border-ring focus-visible:bg-card disabled:cursor-not-allowed disabled:bg-muted/70 disabled:opacity-60 aria-[invalid=true]:border-destructive",
          className
        )}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
