"use client";

import * as React from "react";
import { WifiOff } from "lucide-react";
import { useAppTranslations } from "@/i18n/client";

export function OfflineBanner() {
  const [offline, setOffline] = React.useState(false);
  const t = useAppTranslations("common");

  React.useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("offline", sync);
    window.addEventListener("online", sync);
    return () => {
      window.removeEventListener("offline", sync);
      window.removeEventListener("online", sync);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-50 flex items-center justify-center gap-2 border-b border-warning-foreground/20 bg-warning/95 px-4 py-2 text-xs sm:text-sm font-medium text-warning-foreground backdrop-blur-md"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden="true" />
      <span>{t("offlineBanner")}</span>
    </div>
  );
}
