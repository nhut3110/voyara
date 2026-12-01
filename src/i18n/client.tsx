"use client";

import * as React from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_NAME,
  type AppLocale,
} from "@/i18n/config";
import viMessages from "@/i18n/messages/vi.json";
import { formatMessageTemplate } from "@/i18n/format";

export type AppMessages = typeof viMessages;
export type MessageNamespace = keyof AppMessages;

interface AppI18nContextValue {
  locale: AppLocale;
  messages: AppMessages;
}

const AppI18nContext = React.createContext<AppI18nContextValue>({
  locale: DEFAULT_LOCALE,
  messages: viMessages,
});

export function AppI18nProvider({
  locale,
  messages,
  children,
}: {
  locale: AppLocale;
  messages: AppMessages;
  children: React.ReactNode;
}) {
  const value = React.useMemo(
    () => ({ locale, messages }),
    [locale, messages]
  );
  return (
    <AppI18nContext.Provider value={value}>{children}</AppI18nContext.Provider>
  );
}

export function useAppLocale(): AppLocale {
  return React.useContext(AppI18nContext).locale;
}

export function useAppTranslations<N extends MessageNamespace>(namespace: N) {
  const { messages } = React.useContext(AppI18nContext);
  const bucket = (messages[namespace] ?? viMessages[namespace]) as Record<
    string,
    string
  >;
  const fallbackBucket = viMessages[namespace] as Record<string, string>;

  return React.useCallback(
    <K extends keyof AppMessages[N] & string>(
      key: K,
      values?: Record<string, string | number>
    ): string => {
      const raw = bucket[key] ?? fallbackBucket[key] ?? key;
      return formatMessageTemplate(raw, values);
    },
    [bucket, fallbackBucket]
  );
}

export function setLocaleCookie(nextLocale: AppLocale): void {
  if (typeof document === "undefined") return;
  const maxAge = 60 * 60 * 24 * 365;
  document.cookie = `${LOCALE_COOKIE_NAME}=${encodeURIComponent(nextLocale)}; path=/; max-age=${maxAge}; SameSite=Lax`;
}
