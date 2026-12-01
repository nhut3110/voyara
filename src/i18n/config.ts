export const SUPPORTED_LOCALES = ["vi", "en"] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = "vi";
export const LOCALE_COOKIE_NAME = "VOYARA_LOCALE";

export function isSupportedLocale(value: unknown): value is AppLocale {
  return (
    typeof value === "string" &&
    (SUPPORTED_LOCALES as readonly string[]).includes(value)
  );
}

export function resolveLocaleFromHeader(
  acceptLanguage: string | null | undefined
): AppLocale {
  if (!acceptLanguage) return DEFAULT_LOCALE;
  const parts = acceptLanguage
    .split(",")
    .map((segment) => segment.trim().split(";")[0]?.toLowerCase() ?? "");
  for (const tag of parts) {
    if (tag.startsWith("vi")) return "vi";
    if (tag.startsWith("en")) return "en";
  }
  return DEFAULT_LOCALE;
}

export function toIntlLocaleTag(locale: AppLocale): string {
  return locale === "en" ? "en-US" : "vi-VN";
}
