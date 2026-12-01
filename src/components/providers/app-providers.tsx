"use client";

import { PinConfirmationProvider } from "@/components/providers/pin-confirmation-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import * as React from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";
import { ProgressProvider } from "@bprogress/next/app";
import { NextIntlClientProvider } from "next-intl";
import { AppI18nProvider, type AppMessages } from "@/i18n/client";
import type { AppLocale } from "@/i18n/config";

function RuntimeBrowserEnhancers() {
  const { resolvedTheme } = useTheme();

  // Sync mobile status-bar / PWA chrome color when user manually switches theme
  React.useEffect(() => {
    if (typeof document === "undefined" || !resolvedTheme) return;
    const color = resolvedTheme === "dark" ? "#080C12" : "#F2F5F8";
    let meta = document.querySelector('meta[name="theme-color"]:not([media])');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "theme-color");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", color);
  }, [resolvedTheme]);

  // Adaptive performance guard: disable expensive blur layers on low-core / low-RAM / Data-Saver devices
  // and register public-shell-only PWA service worker in production.
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    const lowCores =
      typeof nav.hardwareConcurrency === "number" &&
      nav.hardwareConcurrency > 0 &&
      nav.hardwareConcurrency <= 4;
    const lowRam =
      typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4;
    const saveData = Boolean(nav.connection?.saveData);

    if (lowCores || lowRam || saveData) {
      document.documentElement.dataset.perf = "lite";
    }

    if (
      process.env.NODE_ENV === "production" &&
      "serviceWorker" in navigator
    ) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Non-blocking progressive enhancement
      });
    }
  }, []);

  return null;
}

export function AppProviders({
  locale,
  messages,
  nonce,
  children,
}: {
  locale: AppLocale;
  messages: AppMessages;
  nonce?: string;
  children: React.ReactNode;
}) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      nonce={nonce}
    >
      <NextIntlClientProvider
        locale={locale}
        messages={messages}
        timeZone="Asia/Ho_Chi_Minh"
      >
        <AppI18nProvider locale={locale} messages={messages}>
          <QueryProvider><ProgressProvider
            height="2px"
            color="var(--primary)"
            options={{ showSpinner: false }}
            shallowRouting
          >
            <RuntimeBrowserEnhancers />
            <PinConfirmationProvider />
            {children}
          </ProgressProvider></QueryProvider>
        </AppI18nProvider>
      </NextIntlClientProvider>
    </NextThemesProvider>
  );
}
