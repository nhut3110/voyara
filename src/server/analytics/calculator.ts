import Decimal from "decimal.js";
import { getCategoryBySlug } from "@/lib/catalogs";
import { CHART_REST_COLOR, getStableChartColorForSlug } from "@/lib/design-tokens";
import type { ExpenseDto } from "@/server/ledger/service";
import type { ExpenseStage, FxMode } from "@/lib/money";

function parseYmdToUtcDays(ymd: string): number {
  const [y = 1970, m = 1, d = 1] = ymd.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function utcDaysToYmd(days: number): string {
  return new Date(days * 86_400_000).toISOString().slice(0, 10);
}

function getIsoMondayYmd(ymd: string): string {
  const [y = 1970, m = 1, d = 1] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7; // 1 = Monday .. 7 = Sunday
  dt.setUTCDate(dt.getUTCDate() - (day - 1));
  return dt.toISOString().slice(0, 10);
}

export function enumerateInclusiveDays(startYmd: string, endYmd: string): string[] {
  const s = parseYmdToUtcDays(startYmd);
  const e = parseYmdToUtcDays(endYmd);
  if (e < s || e - s > 365) return [];
  const out: string[] = [];
  for (let d = s; d <= e; d++) {
    out.push(utcDaysToYmd(d));
  }
  return out;
}

export function computeAnalyticsFromExpenses(params: {
  allActiveExpenses: readonly ExpenseDto[];
  filteredExpenses: readonly ExpenseDto[];
  space: {
    homeCurrencyCode: string;
    homeCurrencyScale: number;
    startDate: string;
    endDate: string;
    budgetHomeMinor: string | null;
    todayInSpaceTz: string;
  };
  dailyWindow?: { dateFrom: string; dateTo: string } | null;
}) {
  const { allActiveExpenses, filteredExpenses, space } = params;

  // 1. Whole-space totals across ALL three stages
  let wholeTotal = new Decimal(0);
  const wholeByStage: Record<ExpenseStage, Decimal> = {
    preparation: new Decimal(0),
    during_trip: new Decimal(0),
    after_trip: new Decimal(0),
  };

  for (const e of allActiveExpenses) {
    const amt = new Decimal(e.amount_home_minor);
    wholeTotal = wholeTotal.plus(amt);
    wholeByStage[e.expense_stage] = wholeByStage[e.expense_stage].plus(amt);
  }

  // 2. Budget & pace (docs/09: N = (end - start) + 1; remaining_including_today)
  const sDay = parseYmdToUtcDays(space.startDate);
  const eDay = parseYmdToUtcDays(space.endDate);
  const tDay = parseYmdToUtcDays(space.todayInSpaceTz);
  const tripLengthDays = Math.max(1, eDay - sDay + 1);
  const elapsedDays = Math.min(
    tripLengthDays,
    Math.max(0, tDay - sDay + 1)
  );
  const maxTodayStart = Math.max(tDay, sDay);
  const remainingDaysIncludingToday = Math.min(
    tripLengthDays,
    Math.max(0, eDay - maxTodayStart + 1)
  );

  let remainingHomeMinor: string | null = null;
  let usedPercent: string | null = null;
  let dailyGuideHomeMinor: string | null = null;
  let overBudget = false;

  if (space.budgetHomeMinor !== null) {
    const budgetDec = new Decimal(space.budgetHomeMinor);
    const rem = budgetDec.minus(wholeTotal);
    remainingHomeMinor = rem.toFixed(0);
    overBudget = rem.lt(0);
    usedPercent = budgetDec.gt(0)
      ? wholeTotal.div(budgetDec).mul(100).toDecimalPlaces(1).toFixed(1)
      : null;

    if (!overBudget && tDay <= eDay && remainingDaysIncludingToday > 0) {
      dailyGuideHomeMinor = rem
        .div(remainingDaysIncludingToday)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
        .toFixed(0);
    }
  }

  // 3. Filtered subtotal & average
  let filteredTotal = new Decimal(0);
  for (const e of filteredExpenses) {
    filteredTotal = filteredTotal.plus(new Decimal(e.amount_home_minor));
  }
  const filteredAvgPerExpense =
    filteredExpenses.length > 0
      ? filteredTotal
          .div(filteredExpenses.length)
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
          .toFixed(0)
      : "0";

  // 4. Category distribution (top 8 + aggregated "Khác" distinct from real `other` slug)
  const catMap = new Map<string, { amount: Decimal; count: number }>();
  for (const e of filteredExpenses) {
    const cur = catMap.get(e.category_slug) ?? {
      amount: new Decimal(0),
      count: 0,
    };
    cur.amount = cur.amount.plus(new Decimal(e.amount_home_minor));
    cur.count += 1;
    catMap.set(e.category_slug, cur);
  }

  const sortedCats = Array.from(catMap.entries())
    .map(([slug, v]) => {
      const cat = getCategoryBySlug(slug);
      const pct = filteredTotal.gt(0)
        ? v.amount.div(filteredTotal).mul(100).toDecimalPlaces(1).toFixed(1)
        : "0.0";
      return {
        categorySlug: slug,
        labelVi: cat?.label_vi ?? slug,
        icon: cat?.icon ?? "circle-ellipsis",
        colorHex: getStableChartColorForSlug(slug),
        amountHomeMinor: v.amount.toFixed(0),
        count: v.count,
        percent: pct,
        isAggregatedRest: false,
      };
    })
    .sort((a, b) => {
      const diff = new Decimal(b.amountHomeMinor).cmp(a.amountHomeMinor);
      return diff !== 0 ? diff : a.categorySlug.localeCompare(b.categorySlug);
    });

  let byCategory = sortedCats;
  if (sortedCats.length > 8) {
    const top8 = sortedCats.slice(0, 8);
    const rest = sortedCats.slice(8);
    let restAmt = new Decimal(0);
    let restCnt = 0;
    for (const r of rest) {
      restAmt = restAmt.plus(new Decimal(r.amountHomeMinor));
      restCnt += r.count;
    }
    byCategory = [
      ...top8,
      {
        categorySlug: "__aggregated_rest__",
        labelVi: "Nhóm còn lại",
        icon: "layers",
        colorHex: CHART_REST_COLOR,
        amountHomeMinor: restAmt.toFixed(0),
        count: restCnt,
        percent: filteredTotal.gt(0)
          ? restAmt.div(filteredTotal).mul(100).toDecimalPlaces(1).toFixed(1)
          : "0.0",
        isAggregatedRest: true,
      },
    ];
  }

  // 5. Declared Daily Trip Series (during_trip within planned range or explicit bounded window <=366 days)
  const winFrom = params.dailyWindow?.dateFrom ?? space.startDate;
  const winTo = params.dailyWindow?.dateTo ?? space.endDate;
  const daysList = enumerateInclusiveDays(winFrom, winTo);
  const dailySource = params.dailyWindow
    ? filteredExpenses
    : allActiveExpenses.filter((e) => e.expense_stage === "during_trip");

  const byDayMap = new Map<string, { amount: Decimal; count: number }>();
  for (const e of dailySource) {
    if (e.expense_date >= winFrom && e.expense_date <= winTo) {
      const cur = byDayMap.get(e.expense_date) ?? {
        amount: new Decimal(0),
        count: 0,
      };
      cur.amount = cur.amount.plus(new Decimal(e.amount_home_minor));
      cur.count += 1;
      byDayMap.set(e.expense_date, cur);
    }
  }

  let runningCumulative = new Decimal(0);
  let dailyWindowTotal = new Decimal(0);
  const dailySeries = daysList.map((day, index) => {
    const entry = byDayMap.get(day);
    const amt = entry ? entry.amount : new Decimal(0);
    dailyWindowTotal = dailyWindowTotal.plus(amt);
    runningCumulative = runningCumulative.plus(amt);
    const linearGuide =
      space.budgetHomeMinor !== null && daysList.length > 0
        ? new Decimal(space.budgetHomeMinor)
            .mul(index + 1)
            .div(daysList.length)
            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
            .toFixed(0)
        : null;
    return {
      date: day,
      amountHomeMinor: amt.toFixed(0),
      cumulativeHomeMinor: runningCumulative.toFixed(0),
      plannedLinearBudgetMinor: linearGuide,
      count: entry?.count ?? 0,
      outsideTripRange: day < space.startDate || day > space.endDate,
    };
  });

  const duringTripDailyAverageMinor =
    daysList.length > 0
      ? dailyWindowTotal
          .div(daysList.length)
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
          .toFixed(0)
      : "0";

  // 6. Payer breakdown (strictly keyed by payer_key so member vs external never merge)
  const payerMap = new Map<
    string,
    {
      payerKey: string;
      payerKind: "member" | "external";
      displayName: string;
      amount: Decimal;
      count: number;
    }
  >();
  for (const e of filteredExpenses) {
    const cur = payerMap.get(e.payer_key) ?? {
      payerKey: e.payer_key,
      payerKind: e.payer_kind,
      displayName: e.payer_display_name_snapshot,
      amount: new Decimal(0),
      count: 0,
    };
    cur.amount = cur.amount.plus(new Decimal(e.amount_home_minor));
    cur.count += 1;
    payerMap.set(e.payer_key, cur);
  }
  const byPayer = Array.from(payerMap.values())
    .map((p) => ({
      payerKey: p.payerKey,
      payerKind: p.payerKind,
      displayName: p.displayName,
      amountHomeMinor: p.amount.toFixed(0),
      count: p.count,
      percent: filteredTotal.gt(0)
        ? p.amount.div(filteredTotal).mul(100).toDecimalPlaces(1).toFixed(1)
        : "0.0",
    }))
    .sort((a, b) => new Decimal(b.amountHomeMinor).cmp(a.amountHomeMinor));

  // 7. Native Currency breakdown (NEVER summing native amounts across currencies!)
  const curMap = new Map<
    string,
    {
      code: string;
      scale: number;
      nativeMinor: Decimal;
      homeMinor: Decimal;
      count: number;
    }
  >();
  for (const e of filteredExpenses) {
    const cur = curMap.get(e.foreign_currency_code) ?? {
      code: e.foreign_currency_code,
      scale: e.foreign_currency_scale,
      nativeMinor: new Decimal(0),
      homeMinor: new Decimal(0),
      count: 0,
    };
    cur.nativeMinor = cur.nativeMinor.plus(new Decimal(e.amount_foreign_minor));
    cur.homeMinor = cur.homeMinor.plus(new Decimal(e.amount_home_minor));
    cur.count += 1;
    curMap.set(e.foreign_currency_code, cur);
  }
  const byCurrency = Array.from(curMap.values())
    .map((c) => ({
      currencyCode: c.code,
      currencyScale: c.scale,
      nativeTotalMinor: c.nativeMinor.toFixed(0),
      homeSubtotalMinor: c.homeMinor.toFixed(0),
      count: c.count,
    }))
    .sort((a, b) => new Decimal(b.homeSubtotalMinor).cmp(a.homeSubtotalMinor));

  // 8. FX Provenance breakdown
  const fxMap = new Map<FxMode, { amount: Decimal; count: number }>();
  for (const e of filteredExpenses) {
    const cur = fxMap.get(e.fx_mode) ?? { amount: new Decimal(0), count: 0 };
    cur.amount = cur.amount.plus(new Decimal(e.amount_home_minor));
    cur.count += 1;
    fxMap.set(e.fx_mode, cur);
  }
  const byFxMode = (
    ["home_paid", "manual_rate", "api_quote", "identity"] as const
  ).map((mode) => {
    const v = fxMap.get(mode);
    return {
      fxMode: mode,
      amountHomeMinor: v ? v.amount.toFixed(0) : "0",
      count: v?.count ?? 0,
    };
  });

  // 9. Category Trend (daily if span <= 21 days, else ISO-Monday weekly)
  const useWeekly = daysList.length > 21;
  const trendMap = new Map<string, Record<string, Decimal>>();
  for (const e of filteredExpenses) {
    const bucket = useWeekly
      ? getIsoMondayYmd(e.expense_date)
      : e.expense_date;
    const rec = trendMap.get(bucket) ?? {};
    rec[e.category_slug] = (rec[e.category_slug] ?? new Decimal(0)).plus(
      new Decimal(e.amount_home_minor)
    );
    trendMap.set(bucket, rec);
  }
  const categoryTrend = {
    granularity: useWeekly ? ("weekly_iso_monday" as const) : ("daily" as const),
    buckets: Array.from(trendMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([bucket, values]) => ({
        bucket,
        totalsByCategoryMinor: Object.fromEntries(
          Object.entries(values).map(([k, v]) => [k, v.toFixed(0)])
        ),
      })),
  };

  // 10. Top 10 Largest Expenses (ties broken deterministically by expense_date DESC, id DESC)
  const largestExpenses = [...filteredExpenses]
    .sort((a, b) => {
      const cmp = new Decimal(b.amount_home_minor).cmp(a.amount_home_minor);
      if (cmp !== 0) return cmp;
      const dateCmp = b.expense_date.localeCompare(a.expense_date);
      return dateCmp !== 0 ? dateCmp : b.id.localeCompare(a.id);
    })
    .slice(0, 10);

  return {
    wholeSpace: {
      totalHomeMinor: wholeTotal.toFixed(0),
      expenseCount: allActiveExpenses.length,
      byStage: {
        preparation: wholeByStage.preparation.toFixed(0),
        during_trip: wholeByStage.during_trip.toFixed(0),
        after_trip: wholeByStage.after_trip.toFixed(0),
      },
    },
    filtered: {
      totalHomeMinor: filteredTotal.toFixed(0),
      expenseCount: filteredExpenses.length,
      averagePerExpenseMinor: filteredAvgPerExpense,
    },
    budget: {
      budgetHomeMinor: space.budgetHomeMinor,
      remainingHomeMinor,
      usedPercent,
      overBudget,
      tripLengthDays,
      elapsedDays,
      remainingDaysIncludingToday,
      dailyGuideHomeMinor,
    },
    dailyTripSeries: {
      scopeLabel: params.dailyWindow
        ? "Khoảng ngày đã chọn"
        : "Chi trong lịch trình (Trong chuyến đi)",
      dateFrom: winFrom,
      dateTo: winTo,
      totalHomeMinor: dailyWindowTotal.toFixed(0),
      dailyAverageMinor: duringTripDailyAverageMinor,
      days: dailySeries,
    },
    byCategory,
    byPayer,
    byCurrency,
    byFxMode,
    categoryTrend,
    largestExpenses,
  };
}

export function compareTwoPeriodsFromExpenses(params: {
  expenses: readonly ExpenseDto[];
  firstFrom: string;
  firstTo: string;
  secondFrom: string;
  secondTo: string;
  expenseStages: readonly ExpenseStage[] | null;
}) {
  const stageSet = params.expenseStages ? new Set(params.expenseStages) : null;
  let firstSum = new Decimal(0);
  let firstCount = 0;
  let secondSum = new Decimal(0);
  let secondCount = 0;

  for (const e of params.expenses) {
    if (stageSet && !stageSet.has(e.expense_stage)) continue;
    if (e.expense_date >= params.firstFrom && e.expense_date <= params.firstTo) {
      firstSum = firstSum.plus(new Decimal(e.amount_home_minor));
      firstCount += 1;
    }
    if (
      e.expense_date >= params.secondFrom &&
      e.expense_date <= params.secondTo
    ) {
      secondSum = secondSum.plus(new Decimal(e.amount_home_minor));
      secondCount += 1;
    }
  }

  const delta = secondSum.minus(firstSum);
  const deltaPct = firstSum.gt(0)
    ? delta.div(firstSum).mul(100).toDecimalPlaces(1).toFixed(1)
    : null;

  return {
    firstTotalHomeMinor: firstSum.toFixed(0),
    firstCount,
    secondTotalHomeMinor: secondSum.toFixed(0),
    secondCount,
    deltaHomeMinor: delta.toFixed(0),
    deltaCount: secondCount - firstCount,
    deltaPercent: deltaPct,
  };
}
