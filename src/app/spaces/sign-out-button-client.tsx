"use client";

import * as React from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useAppLocale } from "@/i18n/client";
import { apiFetch } from "@/lib/api-client";

export function SignOutButtonClient({ appearance = "button" }: { appearance?: "button" | "menu" }) {
  const locale = useAppLocale();
  const isEn = locale === "en";
  const [loading, setLoading] = React.useState(false);

  const handleSignOut = async () => {
    setLoading(true);
    try {
      await apiFetch("/api/v1/auth/sign-out", { method: "POST" });
    } finally {
      window.dispatchEvent(new Event("voyara:session-ended"));
      window.location.replace("/sign-in");
    }
  };

  if (appearance === "menu") {
    return (
      <DropdownMenuItem
        disabled={loading}
        onSelect={(event) => {
          event.preventDefault();
          void handleSignOut();
        }}
        className="min-h-11 rounded-lg text-destructive focus:text-destructive"
      >
        <LogOut className="size-4" aria-hidden="true" />
        {loading ? (isEn ? "Signing out…" : "Đang đăng xuất…") : (isEn ? "Sign out" : "Đăng xuất")}
      </DropdownMenuItem>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={loading}
      onClick={() => void handleSignOut()}
      className="gap-1.5 rounded-full"
    >
      <LogOut className="size-4" aria-hidden="true" />
      <span className="hidden sm:inline">
        {isEn ? "Sign out" : "Đăng xuất"}
      </span>
    </Button>
  );
}
