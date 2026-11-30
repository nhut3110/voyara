import { describe, expect, it } from "vitest";
import {
  computeAnalyticsFromExpenses,
  compareTwoPeriodsFromExpenses,
} from "@/server/analytics/calculator";
import type { ExpenseDto } from "@/server/ledger/service";

function makeExp(overrides: Partial<ExpenseDto>): ExpenseDto {
  return {
    id: overrides.id ?? "exp-1",
    space_id: "space-1",
    category_slug: overrides.category_slug ?? "restaurants",
    title: overrides.title ?? "Lẩu",
    note: null,
    expense_date: overrides.expense_date ?? "2026-11-26",
    expense_stage: overrides.expense_stage ?? "during_trip",
    stage_date_mismatch_acknowledged: false,
    payer_kind: overrides.payer_kind ?? "member",
    payer_user_id:
      overrides.payer_kind === "external"
        ? null
        : (overrides.payer_user_id ?? "user-lan"),
    payer_name: overrides.payer_name ?? null,
    payer_display_name_snapshot: overrides.payer_display_name_snapshot ?? "Lan",
    payer_key: overrides.payer_key ?? "member:user-lan",
    created_by: "user-alice",
    can_edit: true,
    foreign_currency_code: overrides.foreign_currency_code ?? "CNY",
    foreign_currency_scale: overrides.foreign_currency_scale ?? 2,
    home_currency_code: "VND",
    home_currency_scale: 0,
    amount_foreign_minor: overrides.amount_foreign_minor ?? "80000",
    amount_home_minor: overrides.amount_home_minor ?? "3040000",
    fx_mode: overrides.fx_mode ?? "home_paid",
    rate_home_per_foreign: overrides.rate_home_per_foreign ?? "3800",
    fx_observed_date: null,
    fx_provider: null,
    attachment_id: null,
    version: 1,
    created_at: "2026-11-26T10:00:00Z",
    updated_at: "2026-11-26T10:00:00Z",
  };
}

describe("Analytics saved-home reconciliation, stage scope & payer separation (PREP-05, PAYER-04)", () => {
  const allExpenses: ExpenseDto[] = [
    makeExp({
      id: "e-visa",
      title: "Visa",
      category_slug: "visa-documents",
      expense_stage: "preparation",
      expense_date: "2026-11-10",
      foreign_currency_code: "VND",
      foreign_currency_scale: 0,
      amount_foreign_minor: "1500000",
      amount_home_minor: "1500000",
      fx_mode: "identity",
      rate_home_per_foreign: "1",
      payer_kind: "member",
      payer_user_id: "user-lan",
      payer_display_name_snapshot: "Lan",
      payer_key: "member:user-lan",
    }),
    makeExp({
      id: "e-hotpot",
      title: "Lẩu Trùng Khánh",
      category_slug: "restaurants",
      expense_stage: "during_trip",
      expense_date: "2026-11-26",
      foreign_currency_code: "CNY",
      foreign_currency_scale: 2,
      amount_foreign_minor: "80000",
      amount_home_minor: "3040000",
      fx_mode: "home_paid",
      payer_kind: "external",
      payer_user_id: null,
      payer_name: "Lan",
      payer_display_name_snapshot: "Lan",
      payer_key: "external:hash-lan",
    }),
    makeExp({
      id: "e-baggage",
      title: "Hành lý ký gửi thêm",
      category_slug: "flights",
      expense_stage: "after_trip",
      expense_date: "2026-12-06",
      foreign_currency_code: "USD",
      foreign_currency_scale: 2,
      amount_foreign_minor: "1000",
      amount_home_minor: "250000",
      fx_mode: "manual_rate",
      payer_kind: "member",
      payer_user_id: "user-lan",
      payer_display_name_snapshot: "Lan",
      payer_key: "member:user-lan",
    }),
  ];

  it("includes all stages in whole-space budget while isolating during_trip daily metrics and equal-named payers", () => {
    const report = computeAnalyticsFromExpenses({
      allActiveExpenses: allExpenses,
      filteredExpenses: allExpenses,
      space: {
        homeCurrencyCode: "VND",
        homeCurrencyScale: 0,
        startDate: "2026-11-25",
        endDate: "2026-11-28", // 4 days inclusive
        budgetHomeMinor: "10000000",
        todayInSpaceTz: "2026-11-27", // 2 days remaining including today (27, 28)
      },
    });

    // Whole-space total = 1,500,000 + 3,040,000 + 250,000 = 4,790,000 VND
    expect(report.wholeSpace.totalHomeMinor).toBe("4790000");
    expect(report.wholeSpace.byStage.preparation).toBe("1500000");
    expect(report.wholeSpace.byStage.during_trip).toBe("3040000");
    expect(report.wholeSpace.byStage.after_trip).toBe("250000");

    // Budget remaining = 10,000,000 - 4,790,000 = 5,210,000; daily guide / 2 remaining days = 2,605,000
    expect(report.budget.remainingHomeMinor).toBe("5210000");
    expect(report.budget.remainingDaysIncludingToday).toBe(2);
    expect(report.budget.dailyGuideHomeMinor).toBe("2605000");

    // Declared daily-trip chart only includes during_trip in [2026-11-25..2026-11-28] (4 days zero-filled)
    expect(report.dailyTripSeries.days).toHaveLength(4);
    expect(report.dailyTripSeries.totalHomeMinor).toBe("3040000");

    // Member "Lan" and External "Lan" remain separate groups whose sum = 4,790,000!
    expect(report.byPayer).toHaveLength(2);
    const sumPayers = report.byPayer.reduce(
      (acc, p) => acc + BigInt(p.amountHomeMinor),
      0n
    );
    expect(sumPayers.toString()).toBe("4790000");

    // Native currency totals stay separated (VND, CNY, USD) — never summed together
    expect(report.byCurrency.map((c) => c.currencyCode).sort()).toEqual([
      "CNY",
      "USD",
      "VND",
    ]);
  });

  it("handles zero baseline in period comparison without producing Infinity", () => {
    const cmp = compareTwoPeriodsFromExpenses({
      expenses: allExpenses,
      firstFrom: "2026-11-01",
      firstTo: "2026-11-05", // 0 expenses
      secondFrom: "2026-11-25",
      secondTo: "2026-11-28", // 3,040,000 VND
      expenseStages: null,
    });
    expect(cmp.firstTotalHomeMinor).toBe("0");
    expect(cmp.secondTotalHomeMinor).toBe("3040000");
    expect(cmp.deltaHomeMinor).toBe("3040000");
    expect(cmp.deltaPercent).toBeNull();
  });
});
