import { describe, expect, it } from "vitest";
import viMessages from "@/i18n/messages/vi.json";
import enMessages from "@/i18n/messages/en.json";
import {
  isSupportedLocale,
  resolveLocaleFromHeader,
} from "@/i18n/config";
import {
  CATEGORIES,
  getCategoryGroupLabel,
  getCategoryLabel,
} from "@/lib/catalogs";
import manifest from "@/app/manifest";

function extractPlaceholders(str: string): string[] {
  return Array.from(str.matchAll(/\{(\w+)\}/g))
    .map((m) => m[1]!)
    .sort();
}

describe("i18n dictionaries, category localization & PWA manifest", () => {
  it("keeps vi.json and en.json namespaces, keys, and {placeholders} 100% in sync", () => {
    const viNamespaces = Object.keys(viMessages).sort();
    const enNamespaces = Object.keys(enMessages).sort();
    expect(enNamespaces).toEqual(viNamespaces);

    for (const ns of viNamespaces) {
      const viBucket = viMessages[ns as keyof typeof viMessages] as Record<
        string,
        string
      >;
      const enBucket = enMessages[ns as keyof typeof enMessages] as Record<
        string,
        string
      >;
      const viKeys = Object.keys(viBucket).sort();
      const enKeys = Object.keys(enBucket).sort();
      expect(enKeys, `namespace "${ns}" key mismatch`).toEqual(viKeys);

      for (const k of viKeys) {
        expect(viBucket[k]?.trim().length, `empty vi.${ns}.${k}`).toBeGreaterThan(
          0
        );
        expect(enBucket[k]?.trim().length, `empty en.${ns}.${k}`).toBeGreaterThan(
          0
        );
        expect(
          extractPlaceholders(enBucket[k]!),
          `placeholder mismatch in ${ns}.${k}`
        ).toEqual(extractPlaceholders(viBucket[k]!));
      }
    }
  });

  it("negotiates Accept-Language headers cleanly with safe fallback to vi", () => {
    expect(isSupportedLocale("vi")).toBe(true);
    expect(isSupportedLocale("en")).toBe(true);
    expect(isSupportedLocale("fr")).toBe(false);

    expect(resolveLocaleFromHeader("en-US,en;q=0.9,vi;q=0.8")).toBe("en");
    expect(resolveLocaleFromHeader("vi-VN,vi;q=0.9,en;q=0.8")).toBe("vi");
    expect(resolveLocaleFromHeader("ja-JP,ja;q=0.9")).toBe("vi");
    expect(resolveLocaleFromHeader(null)).toBe("vi");
  });

  it("provides both Vietnamese and English labels for all 44 travel categories", () => {
    expect(CATEGORIES.length).toBeGreaterThanOrEqual(44);
    for (const cat of CATEGORIES) {
      expect(getCategoryLabel(cat.slug, "vi")).toBe(cat.label_vi);
      expect(getCategoryLabel(cat.slug, "en")).toBe(cat.label_en);
      expect(getCategoryGroupLabel(cat.group, "en").length).toBeGreaterThan(0);
    }
  });

  it("exports a standalone PWA manifest with canonical Voyara brand icons", () => {
    const m = manifest();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/spaces");
    expect(m.icons?.some((i) => i.src === "/brand/voyara-icon-192.png")).toBe(
      true
    );
    expect(m.icons?.some((i) => i.src === "/brand/voyara-logo.svg")).toBe(true);
  });
});
