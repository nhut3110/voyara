import { describe, expect, it } from "vitest";
import moneyVectors from "@contracts/money-vectors.json";
import stageVectors from "@contracts/trip-stage-vectors.json";
import {
  canonicalRateString,
  formatMinorAmount,
  parseMajorInputToMinor,
  resolveExpenseConversion,
  recalculateOnEdit,
} from "@/lib/money";

describe("Financial vectors & deterministic FX math (MONEY-01..23, PREP-01..07)", () => {
  it("preserves integer zeros when rates arrive as JSON numbers or numeric SQL text", () => {
    for (const rate of ["3800", "3800.000000000000000000", "3800.00"]) {
      expect(canonicalRateString(rate)).toBe("3800");
    }
    expect(canonicalRateString("0.001200000000000000")).toBe("0.0012");
    expect(canonicalRateString("100")).toBe("100");
  });

  it("executes every vector in docs/contracts/money-vectors.json accurately", () => {
    for (const testCase of moneyVectors.cases) {
      if (testCase.id === "conflicting-manual") {
        expect(() =>
          resolveExpenseConversion({
            foreignCurrency: "CNY",
            homeCurrency: "VND",
            amountForeignMinor: "80000",
            fxInput: {
              mode: "home_paid",
              homePaidMinor: testCase.input_home_minor!,
              rateHomePerForeign: testCase.input_rate!,
            } as unknown as Parameters<typeof resolveExpenseConversion>[0]["fxInput"],
          })
        ).toThrowError(/FX_INPUT_CONFLICT/);
        continue;
      }

      if (testCase.id === "invalid-minor-digits") {
        expect(() =>
          parseMajorInputToMinor(testCase.foreign_major_input!, testCase.foreign!)
        ).toThrowError(new RegExp(testCase.expect_error!));
        continue;
      }

      if (testCase.id === "expired-quote") {
        expect(() =>
          resolveExpenseConversion({
            foreignCurrency: "CNY",
            homeCurrency: "VND",
            amountForeignMinor: "80000",
            fxInput: { mode: "api_quote", quoteId: "q1", acceptStale: false },
            quoteGrant: {
              quoteId: "q1",
              spaceId: "s1",
              baseCode: "CNY",
              quoteCode: "VND",
              requestedDate: "2026-11-30",
              observedDate: "2026-11-30",
              rate: "3800",
              provider: "frankfurter_v2",
              expiresAt: new Date(Date.now() - testCase.fixture_age_minutes! * 60_000),
              observedLagHours: 0,
            },
            expectedSpaceId: "s1",
            expenseDate: "2026-11-30",
          })
        ).toThrowError(/FX_QUOTE_EXPIRED/);
        continue;
      }

      if (testCase.id === "stale-not-consented" || testCase.id === "too-old-quote") {
        expect(() =>
          resolveExpenseConversion({
            foreignCurrency: "CNY",
            homeCurrency: "VND",
            amountForeignMinor: "80000",
            fxInput: {
              mode: "api_quote",
              quoteId: "q2",
              acceptStale: Boolean(testCase.accept_stale),
            },
            quoteGrant: {
              quoteId: "q2",
              spaceId: "s1",
              baseCode: "CNY",
              quoteCode: "VND",
              requestedDate: "2026-11-30",
              observedDate: "2026-11-22",
              rate: "3800",
              provider: "frankfurter_v2",
              expiresAt: new Date(Date.now() + 10 * 60_000),
              observedLagHours: testCase.observed_lag_days! * 24,
            },
            expectedSpaceId: "s1",
            expenseDate: "2026-11-30",
          })
        ).toThrowError(new RegExp(testCase.expect_error!));
        continue;
      }

      if (testCase.id === "no-reprice-on-title-edit") {
        const updated = recalculateOnEdit({
          existing: {
            foreignCurrency: "CNY",
            homeCurrency: "VND",
            amountForeignMinor: "80000",
            amountHomeMinor: testCase.saved_home_minor!,
            fxMode: "api_quote",
            rateHomePerForeign: testCase.old_rate!,
            expenseDate: "2026-11-30",
            expenseStage: "during_trip",
          },
          patch: { title: testCase.edit!.title },
        });
        expect(updated.amountHomeMinor).toBe(testCase.expect_home_minor);
        expect(updated.rateHomePerForeign).toBe(testCase.old_rate);
        continue;
      }

      if (testCase.id === "home-input-foreign-edit") {
        const updated = recalculateOnEdit({
          existing: {
            foreignCurrency: testCase.foreign!,
            homeCurrency: testCase.home!,
            amountForeignMinor: testCase.old_foreign_minor!,
            amountHomeMinor: testCase.input_home_minor!,
            fxMode: "home_paid",
            rateHomePerForeign: "3800",
            expenseDate: "2026-11-30",
            expenseStage: "during_trip",
          },
          patch: { amountForeignMinor: testCase.new_foreign_minor! },
        });
        expect(updated.amountHomeMinor).toBe(testCase.expect_home_minor);
        expect(updated.rateHomePerForeign).toBe(testCase.expect_rate);
        continue;
      }

      const run = () =>
        resolveExpenseConversion({
          foreignCurrency: testCase.foreign!,
          homeCurrency: testCase.home!,
          amountForeignMinor: testCase.foreign_minor!,
          fxInput:
            testCase.mode === "home_paid"
              ? { mode: "home_paid", homePaidMinor: testCase.input_home_minor! }
              : testCase.mode === "manual_rate"
                ? { mode: "manual_rate", rateHomePerForeign: testCase.input_rate! }
                : testCase.mode === "identity"
                  ? { mode: "identity" }
                  : { mode: "api_quote", quoteId: "q-fix", acceptStale: false },
          quoteGrant:
            testCase.mode === "api_quote"
              ? {
                  quoteId: "q-fix",
                  spaceId: "s1",
                  baseCode: testCase.foreign!,
                  quoteCode: testCase.home!,
                  requestedDate: testCase.fixture_observed_date!,
                  observedDate: testCase.fixture_observed_date!,
                  rate: testCase.fixture_rate!,
                  provider: "frankfurter_v2",
                  expiresAt: new Date(Date.now() + 600_000),
                  observedLagHours: 0,
                }
              : undefined,
          expectedSpaceId: "s1",
          expenseDate: testCase.fixture_observed_date ?? "2026-11-30",
        });

      if (testCase.expect_error) {
        expect(run, `case ${testCase.id} should fail`).toThrowError(
          new RegExp(testCase.expect_error)
        );
      } else {
        const res = run();
        expect(res.amountHomeMinor, `case ${testCase.id} home_minor`).toBe(
          testCase.expect_home_minor
        );
        if (testCase.expect_rate) {
          expect(res.rateHomePerForeign, `case ${testCase.id} rate`).toBe(
            testCase.expect_rate
          );
        }
        if (testCase.expect_rate_approx) {
          expect(res.rateHomePerForeign.startsWith("3333.333333333333333333")).toBe(true);
        }
      }
    }
  });

  it("satisfies trip-stage vectors (PREP-01..07)", () => {
    for (const sc of stageVectors.cases) {
      if (sc.id === "prep-home-visa") {
        const res = resolveExpenseConversion({
          foreignCurrency: sc.original!,
          homeCurrency: sc.home!,
          amountForeignMinor: sc.original_minor!,
          fxInput: { mode: "identity" },
        });
        expect(res.amountHomeMinor).toBe(sc.expected_home_minor);
        expect(res.rateHomePerForeign).toBe("1");
      } else if (sc.id === "prep-third-currency") {
        const res = resolveExpenseConversion({
          foreignCurrency: sc.original!,
          homeCurrency: sc.home!,
          amountForeignMinor: sc.original_minor!,
          fxInput: { mode: "manual_rate", rateHomePerForeign: sc.input_rate! },
        });
        expect(res.amountHomeMinor).toBe(sc.expected_home_minor);
      } else if (sc.id === "stage-only-edit") {
        const updated = recalculateOnEdit({
          existing: {
            foreignCurrency: "CNY",
            homeCurrency: "VND",
            amountForeignMinor: "80000",
            amountHomeMinor: sc.before_home_minor!,
            fxMode: "home_paid",
            rateHomePerForeign: "3800",
            expenseDate: "2026-11-20",
            expenseStage: "preparation",
          },
          patch: { expenseStage: "during_trip" },
        });
        expect(updated.amountHomeMinor).toBe(sc.expected_home_minor);
      }
    }
  });

  it("rejects zero home rounding on tiny foreign amounts, locale ambiguity, and formats explicitly with ISO code", () => {
    // 0.001 KWD at 0.01 USD -> 0.00001 USD -> rounds to 0 minor units -> rejected!
    expect(() =>
      resolveExpenseConversion({
        foreignCurrency: "KWD",
        homeCurrency: "USD",
        amountForeignMinor: "1",
        fxInput: { mode: "manual_rate", rateHomePerForeign: "0.01" },
      })
    ).toThrowError(/AMOUNT_OUT_OF_RANGE/);

    // Ambiguous pasted string with both dot and comma or ambiguous 3-digit separator
    expect(() => parseMajorInputToMinor("3.500", "CNY", { strictAmbiguity: true })).toThrowError(
      /AMOUNT_AMBIGUOUS/
    );

    expect(formatMinorAmount("3040000", "VND")).toBe("3.040.000 VND");
    expect(formatMinorAmount("80000", "CNY")).toBe("800,00 CNY");
  });
});
