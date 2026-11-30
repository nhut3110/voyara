import { describe, expect, it } from "vitest";
import {
  COUNTRIES,
  TIMEZONES,
  countryDefaults,
  normalizeSearch,
} from "@/lib/travel-options";
import { getCurrencyByCode } from "@/lib/catalogs";

describe("Destination defaults and searchable travel catalog", () => {
  it("uses a supported currency and valid timezone for destination suggestions", () => {
    expect(COUNTRIES.length).toBeGreaterThan(240);
    expect(TIMEZONES.length).toBeGreaterThan(300);
    for (const country of COUNTRIES) {
      const defaults = countryDefaults(country.code);
      if (defaults.currency)
        expect(getCurrencyByCode(defaults.currency)?.selectable).toBe(true);
      if (defaults.timezone)
        expect(
          () => new Intl.DateTimeFormat("vi", { timeZone: defaults.timezone! }),
        ).not.toThrow();
    }
  });
  it("suggests CNY/Shanghai and JPY/Tokyo without changing the user's home currency", () => {
    expect(countryDefaults("CN")).toEqual({
      currency: "CNY",
      timezone: "Asia/Shanghai",
    });
    expect(countryDefaults("JP")).toEqual({
      currency: "JPY",
      timezone: "Asia/Tokyo",
    });
    expect(countryDefaults("VN").currency).toBe("VND");
    expect(countryDefaults("VN").timezone).toBe("Asia/Ho_Chi_Minh");
    expect(countryDefaults("AU").timezone).toBe("Australia/Sydney");
    expect(countryDefaults("US").timezone).toBe("America/New_York");
  });
  it("supports searching Vietnamese labels without accents", () => {
    expect(normalizeSearch("Trung Quốc")).toBe("trung quoc");
    expect(normalizeSearch("Đài Bắc")).toBe("dai bac");
  });
});
