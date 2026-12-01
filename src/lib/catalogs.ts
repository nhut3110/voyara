import currenciesContract from "@contracts/currencies.json";
import categoriesContract from "@contracts/categories.json";

export interface CurrencyEntry {
  code: string;
  numeric_code: string;
  name: string;
  minor_units: number | null;
  selectable: boolean;
  excluded_reason: string | null;
  territories: string[];
}

export interface SelectableCurrencyEntry extends CurrencyEntry {
  minor_units: number;
  selectable: true;
}

export interface CategoryEntry {
  slug: string;
  label_vi: string;
  label_en: string;
  icon: string;
  group: string;
  color_token: string;
  aliases: string[];
  sort_order: number;
}

export const CURRENCY_CATALOG_VERSION = currenciesContract.version;
export const CATEGORY_CATALOG_VERSION = categoriesContract.version;

export const CURRENCIES: readonly CurrencyEntry[] = currenciesContract.currencies;
export const SELECTABLE_CURRENCIES: readonly SelectableCurrencyEntry[] =
  CURRENCIES.filter(
    (c): c is SelectableCurrencyEntry =>
      c.selectable && typeof c.minor_units === "number"
  );

const CURRENCY_BY_CODE = new Map<string, CurrencyEntry>(
  CURRENCIES.map((c) => [c.code.toUpperCase(), c])
);

export const CATEGORIES: readonly CategoryEntry[] = categoriesContract.categories;
const CATEGORY_BY_SLUG = new Map<string, CategoryEntry>(
  CATEGORIES.map((c) => [c.slug, c])
);

export const PRIORITY_CATEGORY_SLUGS = [
  "restaurants",
  "cafes",
  "taxis",
  "metro",
  "hotels",
  "attractions",
] as const;

export const CATEGORY_GROUP_LABELS_VI: Record<string, string> = {
  food: "Ăn uống",
  stay: "Lưu trú",
  transport: "Di chuyển",
  activities: "Trải nghiệm & vé",
  shopping: "Mua sắm",
  connectivity: "Kết nối",
  health: "Sức khỏe & bảo hiểm",
  admin: "Thủ tục & phí",
  daily: "Sinh hoạt",
  other: "Khác",
};

export const CATEGORY_GROUP_LABELS_EN: Record<string, string> = {
  food: "Food & Dining",
  stay: "Stays",
  transport: "Transport",
  activities: "Activities & Tickets",
  shopping: "Shopping",
  connectivity: "Connectivity",
  health: "Health & Insurance",
  admin: "Visas & Fees",
  daily: "Daily Essentials",
  other: "Other",
};

export function getCategoryLabel(
  entryOrSlug: CategoryEntry | string | undefined,
  locale: "vi" | "en" = "vi"
): string {
  const entry =
    typeof entryOrSlug === "string"
      ? getCategoryBySlug(entryOrSlug)
      : entryOrSlug;
  if (!entry) return typeof entryOrSlug === "string" ? entryOrSlug : "";
  return locale === "en" ? entry.label_en : entry.label_vi;
}

export function getCategoryGroupLabel(
  group: string,
  locale: "vi" | "en" = "vi"
): string {
  const dict =
    locale === "en" ? CATEGORY_GROUP_LABELS_EN : CATEGORY_GROUP_LABELS_VI;
  return dict[group] ?? group;
}

export function getCurrencyByCode(code: string): CurrencyEntry | undefined {
  return CURRENCY_BY_CODE.get(code.trim().toUpperCase());
}

export function getSelectableCurrencyOrThrow(
  code: string
): SelectableCurrencyEntry {
  const entry = getCurrencyByCode(code);
  if (!entry || !entry.selectable || typeof entry.minor_units !== "number") {
    throw new Error(`UNSUPPORTED_CURRENCY: ${code}`);
  }
  return entry as SelectableCurrencyEntry;
}

export function getCategoryBySlug(slug: string): CategoryEntry | undefined {
  return CATEGORY_BY_SLUG.get(slug.trim());
}

const CURRENCY_TEXT_ALIASES: Record<string, string> = {
  tệ: "CNY",
  "nhân dân tệ": "CNY",
  yuan: "CNY",
  rmb: "CNY",
  cny: "CNY",
  vnd: "VND",
  đồng: "VND",
  vnđ: "VND",
  usd: "USD",
  jpy: "JPY",
  yên: "JPY",
  krw: "KRW",
  won: "KRW",
  thb: "THB",
  baht: "THB",
  sgd: "SGD",
  eur: "EUR",
  gbp: "GBP",
  twd: "TWD",
  hkd: "HKD",
  myr: "MYR",
  aud: "AUD",
};

export function resolveNaturalCurrencyAlias(token: string): string | null {
  const normalized = token.normalize("NFKC").trim().toLowerCase();
  if (CURRENCY_TEXT_ALIASES[normalized]) {
    return CURRENCY_TEXT_ALIASES[normalized]!;
  }
  const upper = normalized.toUpperCase();
  const entry = CURRENCY_BY_CODE.get(upper);
  return entry?.selectable ? entry.code : null;
}

export function matchCategoryByText(text: string): CategoryEntry | null {
  const normalized = text.normalize("NFKC").trim().toLowerCase();
  if (!normalized) return null;
  for (const cat of CATEGORIES) {
    if (
      cat.slug === normalized ||
      cat.label_vi.toLowerCase() === normalized ||
      cat.label_en.toLowerCase() === normalized
    ) {
      return cat;
    }
  }
  for (const cat of CATEGORIES) {
    for (const alias of cat.aliases) {
      const a = alias.toLowerCase();
      if (normalized.includes(a)) {
        return cat;
      }
    }
  }
  return null;
}
