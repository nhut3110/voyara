"use client";

import { useTheme } from "next-themes";
import { Toaster as SonnerToaster } from "sonner";

export function Toaster() {
  const { resolvedTheme } = useTheme();
  return (
    <SonnerToaster
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="top-center"
      toastOptions={{
        classNames: {
          toast:
            "glass-surface text-popover-foreground rounded-2xl font-sans text-sm",
          description: "text-muted-foreground text-xs",
          actionButton: "bg-primary text-primary-foreground rounded-xl",
          cancelButton: "bg-secondary text-secondary-foreground rounded-xl",
        },
      }}
    />
  );
}
