"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { Download, Table2, BarChart3, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ExpenseStageFilter,
  type StageFilterValue,
} from "@/components/shared/expense-stage-filter";
import { MoneyDisplay } from "@/components/shared/money-display";
import {
  ExpenseRow,
  type ExpenseRowItem,
} from "@/components/shared/expense-row";
import { useAppLocale } from "@/i18n/client";
import type { AppLocale } from "@/i18n/config";
import { getCategoryLabel } from "@/lib/catalogs";
import { formatMinorAmount } from "@/lib/money";
import { apiFetch } from "@/lib/api-client";

interface AnalyticsReportPayload {
  space: {
    id: string;
    name: string;
    home_currency_code: string;
    home_currency_scale: number;
    start_date: string;
    end_date: string;
    timezone: string;
  };
  wholeSpace: {
    totalHomeMinor: string;
    expenseCount: number;
    byStage: {
      preparation: string;
      during_trip: string;
      after_trip: string;
    };
  };
  filtered: {
    totalHomeMinor: string;
    expenseCount: number;
    averagePerExpenseMinor: string;
  };
  budget: {
    budgetHomeMinor: string | null;
    remainingHomeMinor: string | null;
    usedPercent: string | null;
    overBudget: boolean;
    tripLengthDays: number;
    remainingDaysIncludingToday: number;
    dailyGuideHomeMinor: string | null;
  };
  dailyTripSeries: {
    scopeLabel: string;
    dateFrom: string;
    dateTo: string;
    totalHomeMinor: string;
    dailyAverageMinor: string;
    days: Array<{
      date: string;
      amountHomeMinor: string;
      cumulativeHomeMinor: string;
      count: number;
    }>;
  };
  byCategory: Array<{
    categorySlug: string;
    labelVi: string;
    colorHex: string;
    amountHomeMinor: string;
    count: number;
    percent: string;
    isAggregatedRest?: boolean;
  }>;
  byPayer: Array<{
    payerKey: string;
    payerKind: "member" | "external";
    displayName: string;
    amountHomeMinor: string;
    count: number;
    percent: string;
  }>;
  byCurrency: Array<{
    currencyCode: string;
    nativeTotalMinor: string;
    homeSubtotalMinor: string;
    count: number;
  }>;
  byFxMode: Array<{
    fxMode: string;
    amountHomeMinor: string;
    count: number;
  }>;
  largestExpenses: ExpenseRowItem[];
  comparison?: {
    firstTotalHomeMinor: string;
    firstCount: number;
    secondTotalHomeMinor: string;
    secondCount: number;
    deltaHomeMinor: string;
    deltaPercent: string | null;
  } | null;
}

const FX_MODE_NAMES: Record<AppLocale, Record<string, string>> = {
  vi: {
    home_paid: "Tiền thực trả",
    manual_rate: "Tỉ giá nhập tay",
    api_quote: "Frankfurter",
    identity: "Tiền gốc (1:1)",
  },
  en: {
    home_paid: "Exact home charge",
    manual_rate: "Manual rate",
    api_quote: "Frankfurter quote",
    identity: "Home currency (1:1)",
  },
};

export function AnalyticsClient({
  spaceId,
  initialReport,
}: {
  spaceId: string;
  initialReport: AnalyticsReportPayload;
}) {
  const router = useRouter();
  const locale = useAppLocale();
  const isEn = locale === "en";
  const numberLocale = isEn ? "en-US" : "vi-VN";

  const [stage, setStage] = React.useState<StageFilterValue>("all");
  const [report, setReport] =
    React.useState<AnalyticsReportPayload>(initialReport);
  const [previousInitialReport, setPreviousInitialReport] = React.useState(initialReport);
  if (previousInitialReport !== initialReport) {
    setPreviousInitialReport(initialReport);
    if (stage === "all") setReport(initialReport);
  }
  const [loading, setLoading] = React.useState(false);

  const [categoryViewMode, setCategoryViewMode] = React.useState<
    "chart" | "table"
  >("chart");
  const [dailyViewMode, setDailyViewMode] = React.useState<"chart" | "table">(
    "chart"
  );

  const [cmpFirstFrom, setCmpFirstFrom] = React.useState(
    initialReport.space.start_date
  );
  const [cmpFirstTo, setCmpFirstTo] = React.useState(
    initialReport.space.start_date
  );
  const [cmpSecondFrom, setCmpSecondFrom] = React.useState(
    initialReport.space.end_date
  );
  const [cmpSecondTo, setCmpSecondTo] = React.useState(
    initialReport.space.end_date
  );

  const [csvOpen, setCsvOpen] = React.useState(false);
  const [includeNotes, setIncludeNotes] = React.useState(false);
  const [exportingCsv, setExportingCsv] = React.useState(false);

  const homeCode = report.space.home_currency_code;
  const homeScale = report.space.home_currency_scale;
  const scaleDivisor = Math.pow(10, homeScale);
  const requestSequence = React.useRef(0);

  const fetchAnalytics = React.useCallback(
    async (withCompare = false) => {
      const sequence = ++requestSequence.current;
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (stage !== "all") qs.set("expense_stages", stage);
        if (withCompare) {
          qs.set("first_from", cmpFirstFrom);
          qs.set("first_to", cmpFirstTo);
          qs.set("second_from", cmpSecondFrom);
          qs.set("second_to", cmpSecondTo);
        }
        const next = await apiFetch<{ analytics: AnalyticsReportPayload }>(
          `/api/v1/spaces/${encodeURIComponent(spaceId)}/analytics?${qs.toString()}`
        );
        if (sequence === requestSequence.current) setReport(next.analytics);
      } catch (err) {
        if (sequence === requestSequence.current) {
          toast.error(
            err instanceof Error
              ? err.message
              : isEn
                ? "Could not load analytics."
                : "Không thể tải thống kê."
          );
        }
      } finally {
        if (sequence === requestSequence.current) setLoading(false);
      }
    },
    [spaceId, stage, cmpFirstFrom, cmpFirstTo, cmpSecondFrom, cmpSecondTo, isEn]
  );

  const isFirst = React.useRef(true);
  React.useEffect(() => {
    const onChange = () => void fetchAnalytics(false);
    window.addEventListener("voyara:space-changed", onChange);
    return () => window.removeEventListener("voyara:space-changed", onChange);
  }, [fetchAnalytics]);
  React.useEffect(() => {
    if (isFirst.current) {
      isFirst.current = false;
      return;
    }
    void fetchAnalytics(false);
  }, [stage, fetchAnalytics]);

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const created = await apiFetch<{
        export: { id: string; download_url?: string };
      }>(`/api/v1/spaces/${encodeURIComponent(spaceId)}/exports`, {
        method: "POST",
        body: {
          include_notes: includeNotes,
          include_bom: true,
          expense_stages: stage === "all" ? undefined : [stage],
        },
      });
      const dlUrl =
        created.export.download_url ||
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/exports/${encodeURIComponent(created.export.id)}/download`;
      window.location.assign(dlUrl);
      setCsvOpen(false);
      toast.success(isEn ? "Downloading CSV…" : "Đang tải tệp CSV…");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Could not export CSV."
            : "Không thể xuất CSV."
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const resolveCatLabel = (cat: AnalyticsReportPayload["byCategory"][number]) =>
    cat.isAggregatedRest
      ? isEn
        ? "Other categories"
        : cat.labelVi
      : isEn
        ? getCategoryLabel(cat.categorySlug, "en")
        : cat.labelVi;

  const categoryChartData = report.byCategory.map((c) => ({
    ...c,
    label: resolveCatLabel(c),
    majorNumeric: Number(c.amountHomeMinor) / scaleDivisor,
  }));

  const dailyChartData = report.dailyTripSeries.days.map((d) => ({
    ...d,
    shortDate: d.date.slice(5),
    majorNumeric: Number(d.amountHomeMinor) / scaleDivisor,
  }));

  return (
    <div className="flex flex-col gap-4">
      {/* Stage Filter + CSV Export */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <ExpenseStageFilter value={stage} onChange={setStage} className="w-auto min-w-40 max-w-[70%]" />

        <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
          <DialogTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 shrink-0 gap-1.5 rounded-full border-input bg-card px-3.5"
            >
              <Download className="size-4" aria-hidden="true" />
              <span>CSV</span>
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {isEn ? "Export expenses CSV" : "Xuất CSV chi tiêu"}
              </DialogTitle>
              <DialogDescription>
                {isEn
                  ? "UTF-8 BOM format for clean Excel & Numbers import."
                  : "Định dạng UTF-8 BOM, mở chuẩn tiếng Việt trong Excel."}
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/50 p-3.5">
              <Checkbox
                id="csv-include-notes"
                checked={includeNotes}
                onCheckedChange={(c) => setIncludeNotes(Boolean(c))}
              />
              <Label
                htmlFor="csv-include-notes"
                className="cursor-pointer text-sm leading-snug"
              >
                {isEn ? (
                  <>
                    Include <strong>Notes</strong> column (off by default).
                  </>
                ) : (
                  <>
                    Kèm cột <strong>Ghi chú</strong> (mặc định tắt).
                  </>
                )}
              </Label>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCsvOpen(false)}
                className="min-h-11 rounded-full border-input bg-card"
              >
                {isEn ? "Cancel" : "Hủy"}
              </Button>
              <Button
                type="button"
                disabled={exportingCsv}
                onClick={() => void handleExportCsv()}
                className="min-h-11 gap-2 rounded-full"
              >
                {exportingCsv ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="size-4" aria-hidden="true" />
                )}
                <span>{isEn ? "Download CSV" : "Tải CSV"}</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* Compact 2-Column KPI Strip */}
      <div className="liquid-glass liquid-interactive grid grid-cols-2 divide-x divide-hairline rounded-3xl p-4 sm:p-5">
        <div className="pr-3">
          <span className="block text-xs text-muted-foreground">
            {stage === "all"
              ? isEn
                ? "Total spend"
                : "Tổng chi"
              : isEn
                ? "Filtered spend"
                : "Theo bộ lọc"}{" "}
            ({report.filtered.expenseCount} {isEn ? "items" : "khoản"})
          </span>
          <div className="mt-1">
            <MoneyDisplay
              minor={report.filtered.totalHomeMinor}
              currencyCode={homeCode}
              variant="row"
            />
          </div>
        </div>
        <div className="pl-3">
          <span className="block text-xs text-muted-foreground">
            {isEn ? "Daily average" : "Trung bình / ngày"}
          </span>
          <div className="mt-1">
            <MoneyDisplay
              minor={report.dailyTripSeries.dailyAverageMinor}
              currencyCode={homeCode}
              variant="row"
            />
          </div>
        </div>
      </div>

      {/* Organized Analytics Tabs — Keeps Mobile Clean & Scannable */}
      <Tabs defaultValue="charts" className="flex flex-col gap-4">
        <TabsList className="liquid-card grid h-auto w-full grid-cols-3 gap-1 rounded-full p-1 sm:w-fit">
          <TabsTrigger
            value="charts"
            className="min-h-10 whitespace-nowrap rounded-full px-3.5 text-sm data-[state=active]:liquid-pill"
          >
            {isEn ? "Charts" : "Biểu đồ"}
          </TabsTrigger>
          <TabsTrigger
            value="breakdown"
            className="min-h-10 whitespace-nowrap rounded-full px-3.5 text-sm data-[state=active]:liquid-pill"
          >
            {isEn ? "Breakdown" : "Chi tiết"}
          </TabsTrigger>
          <TabsTrigger
            value="compare"
            className="min-h-10 whitespace-nowrap rounded-full px-3.5 text-sm data-[state=active]:liquid-pill"
          >
            {isEn ? "Compare" : "So sánh"}
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Category & Daily Charts */}
        <TabsContent value="charts" className="mt-0 flex flex-col gap-4">
          <Card className="liquid-card border-border bg-card shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="text-base">
                {isEn ? "By category" : "Theo danh mục"}
              </CardTitle>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  setCategoryViewMode((m) => (m === "chart" ? "table" : "chart"))
                }
                className="min-h-11 gap-1.5 rounded-full px-2.5 text-xs text-primary"
              >
                {categoryViewMode === "chart" ? (
                  <>
                    <Table2 className="size-4" aria-hidden="true" />
                    <span>{isEn ? "Table" : "Bảng"}</span>
                  </>
                ) : (
                  <>
                    <BarChart3 className="size-4" aria-hidden="true" />
                    <span>{isEn ? "Chart" : "Biểu đồ"}</span>
                  </>
                )}
              </Button>
            </CardHeader>
            <CardContent className="pt-0">
              {report.byCategory.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {isEn ? "No data yet." : "Chưa có dữ liệu."}
                </p>
              ) : categoryViewMode === "chart" ? (
                <div className="flex flex-col gap-4">
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={categoryChartData}
                        layout="vertical"
                        margin={{ top: 4, right: 12, bottom: 4, left: 0 }}
                      >
                        <XAxis type="number" hide />
                        <YAxis
                          type="category"
                          dataKey="label"
                          width={120}
                          tick={{ fill: "var(--foreground)", fontSize: 12 }}
                        />
                        <RechartsTooltip
                          contentStyle={{
                            backgroundColor: "var(--popover)",
                            borderColor: "var(--border)",
                            borderRadius: "1rem",
                            color: "var(--popover-foreground)",
                          }}
                          itemStyle={{ color: "var(--popover-foreground)" }}
                          formatter={(_val, _name, item) => {
                            const row =
                              item.payload as (typeof categoryChartData)[number];
                            return [
                              `${formatMinorAmount(row.amountHomeMinor, homeCode, numberLocale)} (${row.percent}%)`,
                              row.label,
                            ];
                          }}
                        />
                        <Bar
                          isAnimationActive={false}
                          dataKey="majorNumeric"
                          radius={[0, 6, 6, 0]}
                          onClick={(entry) => {
                            const slug = (
                              entry as unknown as { categorySlug?: string }
                            )?.categorySlug;
                            if (slug && slug !== "__aggregated_rest__") {
                              router.push(
                                `/s/${encodeURIComponent(spaceId)}/expenses?category=${encodeURIComponent(slug)}`
                              );
                            }
                          }}
                        >
                          {categoryChartData.map((entry) => (
                            <Cell
                              key={entry.categorySlug}
                              fill={entry.colorHex}
                              className="cursor-pointer"
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="divide-y divide-border/70 rounded-2xl border border-border">
                    {categoryChartData.map((cat) => (
                      <Link
                        key={cat.categorySlug}
                        href={
                          cat.isAggregatedRest
                            ? `/s/${encodeURIComponent(spaceId)}/expenses`
                            : `/s/${encodeURIComponent(spaceId)}/expenses?category=${encodeURIComponent(cat.categorySlug)}`
                        }
                        className="flex min-h-11 items-center justify-between gap-2 px-3.5 py-2.5 text-sm hover:bg-muted/40"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: cat.colorHex }}
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium text-foreground">
                            {cat.label}
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {cat.percent}%
                          </span>
                        </span>
                        <MoneyDisplay
                          minor={cat.amountHomeMinor}
                          currencyCode={homeCode}
                          variant="subtle"
                          className="shrink-0 font-semibold text-foreground"
                        />
                      </Link>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="voyara-table-region">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">
                          {isEn ? "Category" : "Danh mục"}
                        </TableHead>
                        <TableHead scope="col" className="text-right">
                          %
                        </TableHead>
                        <TableHead scope="col" className="text-right">
                          {isEn ? `Total (${homeCode})` : `Tổng (${homeCode})`}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {categoryChartData.map((cat) => (
                        <TableRow key={cat.categorySlug}>
                          <TableCell className="font-medium">
                            {cat.label} ({cat.count})
                          </TableCell>
                          <TableCell className="money-tabular text-right">
                            {cat.percent}%
                          </TableCell>
                          <TableCell className="text-right">
                            <MoneyDisplay
                              minor={cat.amountHomeMinor}
                              currencyCode={homeCode}
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="liquid-card border-border bg-card shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="text-base">
                {isEn ? "Daily spend" : "Chi theo ngày"}
              </CardTitle>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  setDailyViewMode((m) => (m === "chart" ? "table" : "chart"))
                }
                className="min-h-11 gap-1.5 rounded-full px-2.5 text-xs text-primary"
              >
                {dailyViewMode === "chart" ? (
                  <>
                    <Table2 className="size-4" aria-hidden="true" />
                    <span>{isEn ? "Table" : "Bảng"}</span>
                  </>
                ) : (
                  <>
                    <BarChart3 className="size-4" aria-hidden="true" />
                    <span>{isEn ? "Chart" : "Biểu đồ"}</span>
                  </>
                )}
              </Button>
            </CardHeader>
            <CardContent className="pt-0">
              {dailyViewMode === "chart" ? (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dailyChartData}>
                      <XAxis
                        dataKey="shortDate"
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <YAxis hide />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: "var(--popover)",
                          borderColor: "var(--border)",
                          borderRadius: "1rem",
                          color: "var(--popover-foreground)",
                        }}
                        itemStyle={{ color: "var(--popover-foreground)" }}
                        formatter={(_v, _n, item) => {
                          const d =
                            item.payload as (typeof dailyChartData)[number];
                          return [
                            formatMinorAmount(
                              d.amountHomeMinor,
                              homeCode,
                              numberLocale
                            ),
                            d.date,
                          ];
                        }}
                      />
                      <Bar
                        isAnimationActive={false}
                        dataKey="majorNumeric"
                        fill="var(--chart-1)"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="voyara-table-region">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">
                          {isEn ? "Date" : "Ngày"}
                        </TableHead>
                        <TableHead scope="col" className="text-right">
                          {isEn ? "Daily" : "Trong ngày"}
                        </TableHead>
                        <TableHead scope="col" className="text-right">
                          {isEn ? "Cumulative" : "Lũy kế"}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.dailyTripSeries.days.map((d) => (
                        <TableRow key={d.date}>
                          <TableCell className="font-medium">{d.date}</TableCell>
                          <TableCell className="text-right">
                            <MoneyDisplay
                              minor={d.amountHomeMinor}
                              currencyCode={homeCode}
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <MoneyDisplay
                              minor={d.cumulativeHomeMinor}
                              currencyCode={homeCode}
                              variant="subtle"
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Payer, Native Currency, FX Mode & Largest Expenses */}
        <TabsContent value="breakdown" className="mt-0 flex flex-col gap-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="liquid-card border-border bg-card shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {isEn ? "By payer" : "Theo người trả"}
                </CardTitle>
              </CardHeader>
              <CardContent className="voyara-table-region pt-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">
                        {isEn ? "Payer" : "Người trả"}
                      </TableHead>
                      <TableHead scope="col" className="text-right">
                        %
                      </TableHead>
                      <TableHead scope="col" className="text-right">
                        {homeCode}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.byPayer.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={3}
                          className="text-center text-muted-foreground"
                        >
                          {isEn ? "No data yet" : "Chưa có dữ liệu"}
                        </TableCell>
                      </TableRow>
                    ) : (
                      report.byPayer.map((p) => (
                        <TableRow key={p.payerKey}>
                          <TableCell className="font-medium">
                            {p.displayName}
                            {p.payerKind === "external" && (
                              <Badge variant="outline" className="ml-1.5 text-xs">
                                {isEn ? "Guest" : "Ngoài"}
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="money-tabular text-right">
                            {p.percent}%
                          </TableCell>
                          <TableCell className="text-right">
                            <MoneyDisplay
                              minor={p.amountHomeMinor}
                              currencyCode={homeCode}
                            />
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card className="liquid-card border-border bg-card shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {isEn ? "By original currency" : "Theo tiền tệ gốc"}
                </CardTitle>
              </CardHeader>
              <CardContent className="voyara-table-region pt-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">
                        {isEn ? "Currency" : "Tiền"}
                      </TableHead>
                      <TableHead scope="col" className="text-right">
                        {isEn ? "Original" : "Nguyên tệ"}
                      </TableHead>
                      <TableHead scope="col" className="text-right">
                        {homeCode}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.byCurrency.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={3}
                          className="text-center text-muted-foreground"
                        >
                          {isEn ? "No data yet" : "Chưa có dữ liệu"}
                        </TableCell>
                      </TableRow>
                    ) : (
                      report.byCurrency.map((c) => (
                        <TableRow key={c.currencyCode}>
                          <TableCell className="font-semibold">
                            {c.currencyCode} ({c.count})
                          </TableCell>
                          <TableCell className="text-right">
                            <MoneyDisplay
                              minor={c.nativeTotalMinor}
                              currencyCode={c.currencyCode}
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <MoneyDisplay
                              minor={c.homeSubtotalMinor}
                              currencyCode={homeCode}
                              variant="subtle"
                            />
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>

          <Card className="liquid-card border-border bg-card shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                {isEn ? "FX rate sources" : "Nguồn tỉ giá"}
              </CardTitle>
            </CardHeader>
            <CardContent className="voyara-table-region pt-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">
                      {isEn ? "Source" : "Nguồn"}
                    </TableHead>
                    <TableHead scope="col" className="text-right">
                      {isEn ? "Items" : "Khoản"}
                    </TableHead>
                    <TableHead scope="col" className="text-right">
                      {isEn ? `Total (${homeCode})` : `Tổng (${homeCode})`}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.byFxMode.map((fx) => (
                    <TableRow key={fx.fxMode}>
                      <TableCell className="font-medium">
                        {FX_MODE_NAMES[locale][fx.fxMode] ?? fx.fxMode}
                      </TableCell>
                      <TableCell className="money-tabular text-right">
                        {fx.count}
                      </TableCell>
                      <TableCell className="text-right">
                        <MoneyDisplay
                          minor={fx.amountHomeMinor}
                          currencyCode={homeCode}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {report.largestExpenses.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-sm font-semibold text-muted-foreground">
                {isEn ? "Largest expenses" : "Khoản chi lớn nhất"}
              </h2>
              <div className="liquid-card divide-y divide-border/70 overflow-hidden rounded-3xl">
                {report.largestExpenses.map((exp) => (
                  <ExpenseRow
                    key={exp.id}
                    expense={exp}
                    variant="list"
                    href={`/s/${encodeURIComponent(spaceId)}/expenses/${encodeURIComponent(exp.id)}`}
                  />
                ))}
              </div>
            </section>
          )}
        </TabsContent>

        {/* Tab 3: Period Comparison */}
        <TabsContent value="compare" className="mt-0">
          <Card className="liquid-card border-border bg-card shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                {isEn ? "Compare two date ranges" : "So sánh 2 khoảng ngày"}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 pt-0">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="cmp-1-from">
                    {isEn ? "Period 1 · from" : "Kỳ 1 · từ"}
                  </Label>
                  <Input
                    id="cmp-1-from"
                    type="date"
                    value={cmpFirstFrom}
                    onChange={(e) => setCmpFirstFrom(e.target.value)}
                    className="min-h-11 text-base"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="cmp-1-to">{isEn ? "to" : "đến"}</Label>
                  <Input
                    id="cmp-1-to"
                    type="date"
                    value={cmpFirstTo}
                    onChange={(e) => setCmpFirstTo(e.target.value)}
                    className="min-h-11 text-base"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="cmp-2-from">
                    {isEn ? "Period 2 · from" : "Kỳ 2 · từ"}
                  </Label>
                  <Input
                    id="cmp-2-from"
                    type="date"
                    value={cmpSecondFrom}
                    onChange={(e) => setCmpSecondFrom(e.target.value)}
                    className="min-h-11 text-base"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="cmp-2-to">{isEn ? "to" : "đến"}</Label>
                  <Input
                    id="cmp-2-to"
                    type="date"
                    value={cmpSecondTo}
                    onChange={(e) => setCmpSecondTo(e.target.value)}
                    className="min-h-11 text-base"
                  />
                </div>
              </div>

              <Button
                type="button"
                disabled={loading}
                onClick={() => void fetchAnalytics(true)}
                className="min-h-11 w-full rounded-full sm:w-fit"
              >
                {loading
                  ? isEn
                    ? "Calculating…"
                    : "Đang tính…"
                  : isEn
                    ? "Compare"
                    : "So sánh"}
              </Button>

              {report.comparison && (
                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-muted/60 p-4 text-sm">
                  <div>
                    <span className="block text-xs text-muted-foreground">
                      {isEn ? "Period 1" : "Kỳ 1"} (
                      {report.comparison.firstCount} {isEn ? "items" : "khoản"})
                    </span>
                    <MoneyDisplay
                      minor={report.comparison.firstTotalHomeMinor}
                      currencyCode={homeCode}
                    />
                  </div>
                  <div>
                    <span className="block text-xs text-muted-foreground">
                      {isEn ? "Period 2" : "Kỳ 2"} (
                      {report.comparison.secondCount}{" "}
                      {isEn ? "items" : "khoản"})
                    </span>
                    <MoneyDisplay
                      minor={report.comparison.secondTotalHomeMinor}
                      currencyCode={homeCode}
                    />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
