import { describe, expect, it } from "vitest";
import {
  computeObservedLagHours,
  parseFrankfurterV2RatePayload,
} from "@/server/fx/frankfurter";

describe("Frankfurter v2 payload validation & lag semantics (MONEY-20..21)", () => {
  it("parses valid Frankfurter v2 array/object rate responses and preserves observed date", () => {
    const parsed = parseFrankfurterV2RatePayload(
      [
        {
          date: "2026-11-27",
          base: "CNY",
          quote: "VND",
          rate: 3887.27,
          providers: ["ECB", "PBOC"],
        },
      ],
      {
        expectedBase: "CNY",
        expectedQuote: "VND",
        maxAllowedDate: "2026-11-30",
      }
    );

    expect(parsed.rate).toBe("3887.27");
    expect(parsed.observedDate).toBe("2026-11-27");
    expect(computeObservedLagHours("2026-11-30", "2026-11-27")).toBe(72);
  });

  it("rejects future observed dates, non-positive rates, and mismatched pairs", () => {
    expect(() =>
      parseFrankfurterV2RatePayload(
        [{ date: "2026-12-02", base: "CNY", quote: "VND", rate: 3800 }],
        {
          expectedBase: "CNY",
          expectedQuote: "VND",
          maxAllowedDate: "2026-11-30",
        }
      )
    ).toThrowError(/FX_INVALID_UPSTREAM/);

    expect(() =>
      parseFrankfurterV2RatePayload(
        [{ date: "2026-11-30", base: "USD", quote: "VND", rate: 25000 }],
        {
          expectedBase: "CNY",
          expectedQuote: "VND",
          maxAllowedDate: "2026-11-30",
        }
      )
    ).toThrowError(/FX_INVALID_UPSTREAM/);

    expect(() =>
      parseFrankfurterV2RatePayload(
        [{ date: "2026-11-30", base: "CNY", quote: "VND", rate: 0 }],
        {
          expectedBase: "CNY",
          expectedQuote: "VND",
          maxAllowedDate: "2026-11-30",
        }
      )
    ).toThrowError(/FX_INVALID_UPSTREAM/);
  });
});
