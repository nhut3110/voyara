import type { AppMessages, MessageNamespace } from "@/i18n/client";
import { formatMessageTemplate } from "@/i18n/format";
import { getMessagesForLocale, resolveServerLocale } from "@/i18n/request";
import viMessages from "@/i18n/messages/vi.json";

export { resolveServerLocale };

export async function getServerI18n<N extends MessageNamespace>(namespace: N) {
  const locale = await resolveServerLocale();
  const messages = getMessagesForLocale(locale);
  const bucket = (messages[namespace] ?? viMessages[namespace]) as Record<
    string,
    string
  >;
  const fallbackBucket = viMessages[namespace] as Record<string, string>;

  const t = <K extends keyof AppMessages[N] & string>(
    key: K,
    values?: Record<string, string | number>
  ): string => {
    const raw = bucket[key] ?? fallbackBucket[key] ?? key;
    return formatMessageTemplate(raw, values);
  };

  return { locale, t };
}
