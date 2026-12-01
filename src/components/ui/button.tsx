import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-[background-color,color,border-color,box-shadow,transform,opacity] duration-[140ms] ease-[var(--ease-voyara)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer select-none",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.22),0_1px_2px_rgb(11_21_32/0.12)] hover:bg-primary-hover active:bg-primary-active",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-muted active:bg-border",
        outline:
          "border border-border bg-card/90 text-foreground shadow-[0_1px_2px_rgb(11_21_32/0.03)] hover:border-input hover:bg-secondary/60 active:bg-secondary",
        ghost:
          "text-foreground hover:bg-secondary/70 active:bg-secondary",
        destructive:
          "bg-destructive text-destructive-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] hover:opacity-92 active:opacity-85",
        link: "text-primary underline-offset-4 hover:underline active:scale-100",
      },
      size: {
        default: "min-h-11 lg:min-h-10 px-4 py-2",
        primary: "min-h-12 lg:min-h-11 px-5 py-2.5 text-base lg:text-sm font-semibold",
        lg: "min-h-12 px-6 py-2.5 text-base font-semibold",
        sm: "min-h-10 lg:min-h-9 px-3 py-1.5 text-xs sm:text-sm rounded-lg",
        icon: "min-h-11 min-w-11 lg:min-h-10 lg:min-w-10 p-2",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      disabled,
      type = "button",
      children,
      ...props
    },
    ref
  ) => {
    if (asChild) {
      return (
        <Slot.Root
          className={cn(buttonVariants({ variant, size, className }))}
          ref={ref}
          {...props}
        >
          {children}
        </Slot.Root>
      );
    }

    return (
      <button
        type={type}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      >
        {loading ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>{children}</span>
          </>
        ) : (
          children
        )}
      </button>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
