import catalog from "@contracts/travel-options.json";
import { getCurrencyByCode } from "@/lib/catalogs";

export const COUNTRIES = catalog.countries;
export const TIMEZONES = catalog.timezones;
// Source zones are alphabetical, including overseas territories; choose a
// recognizable main zone for countries with several, while keeping all choices.
const PRIMARY_TIMEZONES: Record<string, string> = {
  AR: "America/Argentina/Buenos_Aires",
  AU: "Australia/Sydney",
  BR: "America/Sao_Paulo",
  CA: "America/Toronto",
  CD: "Africa/Kinshasa",
  CL: "America/Santiago",
  CN: "Asia/Shanghai",
  EC: "America/Guayaquil",
  ES: "Europe/Madrid",
  FM: "Pacific/Pohnpei",
  GL: "America/Nuuk",
  ID: "Asia/Jakarta",
  KI: "Pacific/Tarawa",
  KZ: "Asia/Almaty",
  MX: "America/Mexico_City",
  MN: "Asia/Ulaanbaatar",
  NZ: "Pacific/Auckland",
  PF: "Pacific/Tahiti",
  PG: "Pacific/Port_Moresby",
  PT: "Europe/Lisbon",
  RU: "Europe/Moscow",
  UA: "Europe/Kyiv",
  US: "America/New_York",
  UZ: "Asia/Tashkent",
  VN: "Asia/Ho_Chi_Minh",
};
export const POPULAR_COUNTRIES = [
  "VN",
  "CN",
  "JP",
  "KR",
  "TH",
  "SG",
  "TW",
  "MY",
];
export const CITIES: Record<string, string[]> = {
  VN: ["Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng", "Đà Lạt", "Phú Quốc", "Hội An"],
  CN: [
    "Trùng Khánh",
    "Thành Đô",
    "Thượng Hải",
    "Bắc Kinh",
    "Quảng Châu",
    "Thâm Quyến",
    "Côn Minh",
    "Lệ Giang",
  ],
  JP: ["Tokyo", "Osaka", "Kyoto", "Fukuoka", "Sapporo"],
  KR: ["Seoul", "Busan", "Jeju"],
  TH: ["Bangkok", "Chiang Mai", "Phuket", "Krabi"],
  SG: ["Singapore"],
  TW: ["Đài Bắc", "Đài Trung", "Cao Hùng"],
  MY: ["Kuala Lumpur", "Penang", "Langkawi"],
  ID: ["Bali", "Jakarta", "Yogyakarta"],
  FR: ["Paris", "Nice", "Lyon"],
  IT: ["Rome", "Florence", "Venice", "Milan"],
  AU: ["Sydney", "Melbourne", "Brisbane"],
  US: ["New York", "Los Angeles", "San Francisco", "Seattle"],
  GB: ["London", "Edinburgh", "Manchester"],
};

export function countryDefaults(code: string) {
  const country = COUNTRIES.find((c) => c.code === code);
  return {
    currency:
      country?.currencies.find((c) => getCurrencyByCode(c)?.selectable) ?? null,
    timezone: PRIMARY_TIMEZONES[code] ?? country?.timezones[0] ?? null,
  };
}

export function localToday(timezone = "Asia/Shanghai") {
  // The initial destination's calendar day is identical during SSR and hydration.
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}
