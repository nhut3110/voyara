"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppLocale } from "@/i18n/client";
import { apiFetch } from "@/lib/api-client";

export function SignOutButtonClient() {
  const router = useRouter();
  const locale = useAppLocale();
  const isEn = locale === "en";
  const [loading, setLoading] = React.useState(false);

  const handleSignOut = async () => {
    setLoading(true);
    try {
      await apiFetch("/api/v1/auth/sign-out", { method: "POST" });
    } finally {
      router.replace("/sign-in");
      router.refresh();
    }
  };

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
