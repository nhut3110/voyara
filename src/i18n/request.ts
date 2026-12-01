import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  LOCALE_COOKIE_NAME,
  resolveLocaleFromHeader,
  type AppLocale,
} from "@/i18n/config";
import viMessages from "@/i18n/messages/vi.json";
import enMessages from "@/i18n/messages/en.json";

export type AppMessages = typeof viMessages;

const MESSAGE_BUNDLES: Record<AppLocale, AppMessages> = {
  vi: viMessages,
  en: enMessages,
};

export async function resolveServerLocale(): Promise<AppLocale> {
  try {
    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
    if (isSupportedLocale(rawCookie)) {
      return rawCookie;
    }
    const headerStore = await headers();
    return resolveLocaleFromHeader(headerStore.get("accept-language"));
  } catch {
    return DEFAULT_LOCALE;
  }
}

export function getMessagesForLocale(locale: AppLocale): AppMessages {
  return MESSAGE_BUNDLES[locale] ?? viMessages;
}

export default getRequestConfig(async () => {
  const locale = await resolveServerLocale();
  return {
    locale,
    messages: getMessagesForLocale(locale),
  };
});
