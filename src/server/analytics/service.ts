import "server-only";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import {
  computeFilterFingerprint,
  listExpensesForSpace,
  type ExpenseFilterParams,
} from "@/server/ledger/service";
import { getTodayInTimezone } from "@/server/fx/frankfurter";
import {
  compareTwoPeriodsFromExpenses,
  computeAnalyticsFromExpenses,
} from "@/server/analytics/calculator";
import { buildSafeExpensesCsv } from "@/lib/csv-export";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { AppError } from "@/server/http/api-response";

export async function getSpaceAnalyticsReport(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  filters: ExpenseFilterParams;
  compare?: {
    firstFrom: string;
    firstTo: string;
    secondFrom: string;
    secondTo: string;
  } | null;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  const [allData, filteredData] = await Promise.all([
    listExpensesForSpace({
      accessToken: params.accessToken,
      userId: params.userId,
      spaceId: params.spaceId,
      filters: { limit: 100 },
    }),
    listExpensesForSpace({
      accessToken: params.accessToken,
      userId: params.userId,
      spaceId: params.spaceId,
      filters: { ...params.filters, limit: 100 },
    }),
  ]);

  // Collect all pages if space has >100 entries so totals never truncate
  const fetchAllPages = async (baseFilters: ExpenseFilterParams) => {
    const collected = [];
    let cursor: string | null = null;
    do {
      const page = await listExpensesForSpace({
        accessToken: params.accessToken,
        userId: params.userId,
        spaceId: params.spaceId,
        filters: { ...baseFilters, limit: 100, cursor },
      });
      collected.push(...page.items);
      cursor = page.next_cursor;
    } while (cursor && collected.length < 50_000);
    return collected;
  };

  const allExpenses =
    allData.next_cursor !== null ? await fetchAllPages({}) : allData.items;
  const filteredExpenses =
    filteredData.next_cursor !== null
      ? await fetchAllPages(params.filters)
      : filteredData.items;

  const todayInSpaceTz = getTodayInTimezone(space.timezone);
  const dailyWindow =
    params.filters.dateFrom && params.filters.dateTo
      ? { dateFrom: params.filters.dateFrom, dateTo: params.filters.dateTo }
      : null;

  const report = computeAnalyticsFromExpenses({
    allActiveExpenses: allExpenses,
    filteredExpenses,
    space: {
      homeCurrencyCode: space.home_currency_code,
      homeCurrencyScale: space.home_currency_scale,
      startDate: space.start_date,
      endDate: space.end_date,
      budgetHomeMinor: space.budget_home_minor,
      todayInSpaceTz,
    },
    dailyWindow,
  });

  const comparison = params.compare
    ? compareTwoPeriodsFromExpenses({
        expenses: allExpenses,
        firstFrom: params.compare.firstFrom,
        firstTo: params.compare.firstTo,
        secondFrom: params.compare.secondFrom,
        secondTo: params.compare.secondTo,
        expenseStages: params.filters.expenseStages ?? null,
      })
    : null;

  return {
    space: {
      id: space.id,
      name: space.name,
      home_currency_code: space.home_currency_code,
      home_currency_scale: space.home_currency_scale,
      start_date: space.start_date,
      end_date: space.end_date,
      timezone: space.timezone,
    },
    filter_fingerprint: computeFilterFingerprint(params.filters),
    as_of: new Date().toISOString(),
    ...report,
    comparison,
  };
}

export async function createAuthorizedCsvExport(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  filters: ExpenseFilterParams;
  includeNotes: boolean;
  includeBom: boolean;
}) {
  // Verify membership first
  await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  const collected = [];
  let cursor: string | null = null;
  do {
    const page = await listExpensesForSpace({
      accessToken: params.accessToken,
      userId: params.userId,
      spaceId: params.spaceId,
      filters: { ...params.filters, limit: 100, cursor },
    });
    collected.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor && collected.length < 50_000);

  const csvBody = buildSafeExpensesCsv(
    collected.map((e) => ({
      id: e.id,
      expenseStage: e.expense_stage,
      expenseDate: e.expense_date,
      title: e.title,
      categorySlug: e.category_slug,
      payerKind: e.payer_kind,
      payerDisplayNameSnapshot: e.payer_display_name_snapshot,
      foreignCurrencyCode: e.foreign_currency_code,
      foreignCurrencyScale: e.foreign_currency_scale,
      amountForeignMinor: e.amount_foreign_minor,
      homeCurrencyCode: e.home_currency_code,
      homeCurrencyScale: e.home_currency_scale,
      amountHomeMinor: e.amount_home_minor,
      fxMode: e.fx_mode,
      rateHomePerForeign: e.rate_home_per_foreign,
      fxObservedDate: e.fx_observed_date,
      fxProvider: e.fx_provider,
      note: e.note,
      hasAttachment: Boolean(e.attachment_id),
    })),
    {
      includeNotes: params.includeNotes,
      includeBom: params.includeBom,
    }
  );

  const pool = getPrivatePgPool();
  const ins = await pool.query(
    `INSERT INTO private.csv_exports (
       space_id, requested_by, include_notes, include_bom, filter_json, row_count, csv_body
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, row_count, expires_at`,
    [
      params.spaceId,
      params.userId,
      params.includeNotes,
      params.includeBom,
      JSON.stringify(params.filters),
      collected.length,
      csvBody,
    ]
  );

  return {
    export_id: ins.rows[0].id as string,
    row_count: Number(ins.rows[0].row_count),
    expires_at: new Date(ins.rows[0].expires_at as Date).toISOString(),
  };
}

export async function downloadReauthorizedCsvExport(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  exportId: string;
}): Promise<{ csvBody: string; filename: string }> {
  // Re-verify LIVE active membership at download time (AUTHZ-04: removed member denied!)
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  const pool = getPrivatePgPool();
  const res = await pool.query(
    `SELECT csv_body, created_at
     FROM private.csv_exports
     WHERE id = $1
       AND space_id = $2
       AND requested_by = $3
       AND expires_at > now()`,
    [params.exportId, params.spaceId, params.userId]
  );

  if (res.rowCount !== 1) {
    throw new AppError({
      code: "NOT_FOUND",
      message: "Tệp xuất CSV không tồn tại hoặc đã hết hạn.",
      status: 404,
    });
  }

  const safeSlug = space.name
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 40) || "voyara";

  return {
    csvBody: res.rows[0].csv_body as string,
    filename: `${safeSlug}-expenses.csv`,
  };
}
