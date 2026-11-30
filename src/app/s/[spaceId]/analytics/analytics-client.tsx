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
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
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
import { MetricCard } from "@/components/shared/metric-card";
import { ExpenseRow, type ExpenseRowItem } from "@/components/shared/expense-row";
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

const FX_MODE_NAMES_VI: Record<string, string> = {
  home_paid: "Suy ra từ tiền thực trả",
  manual_rate: "Tỉ giá nhập tay",
  api_quote: "Tham khảo Frankfurter",
  identity: "Cùng tiền tệ gốc (1:1)",
};

export function AnalyticsClient({
  spaceId,
  initialReport,
}: {
  spaceId: string;
  initialReport: AnalyticsReportPayload;
}) {
  const router = useRouter();
  const [stage, setStage] = React.useState<StageFilterValue>("all");
  const [report, setReport] =
    React.useState<AnalyticsReportPayload>(initialReport);
  const [loading, setLoading] = React.useState(false);

  // Accessible view toggles (Chart vs Semantic Table)
  const [categoryViewMode, setCategoryViewMode] = React.useState<
    "chart" | "table"
  >("chart");
  const [dailyViewMode, setDailyViewMode] = React.useState<"chart" | "table">(
    "chart"
  );

  // Period comparison state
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

  // CSV export dialog state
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
          toast.error(err instanceof Error ? err.message : "Không thể tải thống kê.");
        }
      } finally {
        if (sequence === requestSequence.current) setLoading(false);
      }
    },
    [spaceId, stage, cmpFirstFrom, cmpFirstTo, cmpSecondFrom, cmpSecondTo]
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
      toast.success("Đang tải tệp CSV chi tiêu...");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xuất CSV.");
    } finally {
      setExportingCsv(false);
    }
  };

  const categoryChartData = report.byCategory.map((c) => ({
    ...c,
    majorNumeric: Number(c.amountHomeMinor) / scaleDivisor,
  }));

  const dailyChartData = report.dailyTripSeries.days.map((d) => ({
    ...d,
    shortDate: d.date.slice(5),
    majorNumeric: Number(d.amountHomeMinor) / scaleDivisor,
  }));

  return (
    <div className="flex flex-col gap-6">
      {/* Filter & CSV Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
        <ExpenseStageFilter value={stage} onChange={setStage} />

        <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
          <DialogTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-2 border-input bg-card"
            >
              <Download className="size-4" aria-hidden="true" />
              <span>Xuất CSV</span>
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Xuất bảng chi tiêu ra CSV</DialogTitle>
              <DialogDescription>
                Tệp CSV mã hóa UTF-8 BOM (mở đúng tiếng Việt trong Excel) và tự động chống công thức độc hại.
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/50 p-4">
              <Checkbox
                id="csv-include-notes"
                checked={includeNotes}
                onCheckedChange={(c) => setIncludeNotes(Boolean(c))}
              />
              <Label
                htmlFor="csv-include-notes"
                className="cursor-pointer text-sm leading-snug"
              >
                Bao gồm cột <strong>Ghi chú cá nhân</strong> (mặc định tắt để tránh lộ thông tin riêng khi gửi bảng tính).
              </Label>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCsvOpen(false)}
                className="min-h-11 border-input bg-card"
              >
                Hủy
              </Button>
              <Button
                type="button"
                disabled={exportingCsv}
                onClick={() => void handleExportCsv()}
                className="min-h-11 gap-2"
              >
                {exportingCsv ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="size-4" aria-hidden="true" />
                )}
                <span>Tải tệp CSV</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard
          label="Tổng chi theo bộ lọc hiện tại"
          value={
            <MoneyDisplay
              minor={report.filtered.totalHomeMinor}
              currencyCode={homeCode}
              variant="row"
            />
          }
          sublabel={`${report.filtered.expenseCount} khoản chi`}
        />
        <MetricCard
          label="Trung bình mỗi khoản chi"
          value={
            <MoneyDisplay
              minor={report.filtered.averagePerExpenseMinor}
              currencyCode={homeCode}
              variant="row"
            />
          }
          sublabel="Tính trên tập dữ liệu đang lọc"
        />
        <MetricCard
          label="Tổng chi toàn chuyến (mọi giai đoạn)"
          value={
            <MoneyDisplay
              minor={report.wholeSpace.totalHomeMinor}
              currencyCode={homeCode}
              variant="row"
            />
          }
          sublabel={`Chuẩn bị + Trong chuyến + Sau chuyến (${report.wholeSpace.expenseCount} khoản)`}
        />
      </div>

      {/* Category Distribution Chart + Accessible Table */}
      <Card className="border-border bg-card shadow-none">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Tỷ trọng theo danh mục ({homeCode})</CardTitle>
            <CardDescription>
              Bấm vào một danh mục để mở danh sách khoản chi tương ứng.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              setCategoryViewMode((m) => (m === "chart" ? "table" : "chart"))
            }
            className="min-h-11 gap-1.5"
          >
            {categoryViewMode === "chart" ? (
              <>
                <Table2 className="size-4" aria-hidden="true" />
                <span>Xem dạng bảng</span>
              </>
            ) : (
              <>
                <BarChart3 className="size-4" aria-hidden="true" />
                <span>Xem biểu đồ</span>
              </>
            )}
          </Button>
        </CardHeader>
        <CardContent>
          {report.byCategory.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Chưa có dữ liệu chi tiêu cho bộ lọc này.
            </p>
          ) : categoryViewMode === "chart" ? (
            <div className="flex flex-col gap-6">
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={categoryChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 20, bottom: 4, left: 8 }}
                  >
                    <XAxis type="number" hide />
                    <YAxis
                      type="category"
                      dataKey="labelVi"
                      width={136}
                      tick={{ fill: "#182E35", fontSize: 13 }}
                    />
                    <RechartsTooltip
                      formatter={(_val, _name, item) => {
                        const row = item.payload as (typeof categoryChartData)[number];
                        return [
                          `${formatMinorAmount(row.amountHomeMinor, homeCode, "vi-VN")} (${row.percent}%)`,
                          row.labelVi,
                        ];
                      }}
                    />
                    <Bar
                      dataKey="majorNumeric"
                      radius={[0, 6, 6, 0]}
                      onClick={(entry) => {
                        const slug = (entry as unknown as { categorySlug?: string })?.categorySlug;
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

              {/* Always-visible accessible legend & drilldown buttons */}
              <div className="grid gap-2 sm:grid-cols-2">
                {report.byCategory.map((cat) => (
                  <Link
                    key={cat.categorySlug}
                    href={
                      cat.isAggregatedRest
                        ? `/s/${encodeURIComponent(spaceId)}/expenses`
                        : `/s/${encodeURIComponent(spaceId)}/expenses?category=${encodeURIComponent(cat.categorySlug)}`
                    }
                    className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-2 text-sm hover:bg-muted/60"
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <span
                        className="size-3 shrink-0 rounded-full"
                        style={{ backgroundColor: cat.colorHex }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium text-foreground">
                        {cat.labelVi}
                      </span>
                      <Badge variant="outline" className="text-xs">
                        {cat.percent}%
                      </Badge>
                    </span>
                    <MoneyDisplay
                      minor={cat.amountHomeMinor}
                      currencyCode={homeCode}
                      variant="subtle"
                      className="text-foreground font-semibold"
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
                    <TableHead scope="col">Danh mục</TableHead>
                    <TableHead scope="col" className="text-right">
                      Số khoản
                    </TableHead>
                    <TableHead scope="col" className="text-right">
                      Tỷ trọng
                    </TableHead>
                    <TableHead scope="col" className="text-right">
                      Tổng tiền ({homeCode})
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.byCategory.map((cat) => (
                    <TableRow key={cat.categorySlug}>
                      <TableCell className="font-medium">{cat.labelVi}</TableCell>
                      <TableCell className="money-tabular text-right">
                        {cat.count}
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

      {/* Daily Trip Spend Series */}
      <Card className="border-border bg-card shadow-none">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>{report.dailyTripSeries.scopeLabel}</CardTitle>
            <CardDescription>
              {report.dailyTripSeries.dateFrom} → {report.dailyTripSeries.dateTo} · Trung bình ngày:{" "}
              <MoneyDisplay
                minor={report.dailyTripSeries.dailyAverageMinor}
                currencyCode={homeCode}
                variant="inline"
              />
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              setDailyViewMode((m) => (m === "chart" ? "table" : "chart"))
            }
            className="min-h-11 gap-1.5"
          >
            {dailyViewMode === "chart" ? (
              <>
                <Table2 className="size-4" aria-hidden="true" />
                <span>Xem bảng theo ngày</span>
              </>
            ) : (
              <>
                <BarChart3 className="size-4" aria-hidden="true" />
                <span>Xem biểu đồ</span>
              </>
            )}
          </Button>
        </CardHeader>
        <CardContent>
          {dailyViewMode === "chart" ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyChartData}>
                  <XAxis
                    dataKey="shortDate"
                    tick={{ fill: "#56645F", fontSize: 12 }}
                  />
                  <YAxis hide />
                  <RechartsTooltip
                    formatter={(_v, _n, item) => {
                      const d = item.payload as (typeof dailyChartData)[number];
                      return [
                        formatMinorAmount(d.amountHomeMinor, homeCode, "vi-VN"),
                        `Ngày ${d.date}`,
                      ];
                    }}
                  />
                  <Bar
                    dataKey="majorNumeric"
                    fill="#176B63"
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
                    <TableHead scope="col">Ngày</TableHead>
                    <TableHead scope="col" className="text-right">
                      Số khoản
                    </TableHead>
                    <TableHead scope="col" className="text-right">
                      Chi trong ngày
                    </TableHead>
                    <TableHead scope="col" className="text-right">
                      Lũy kế
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.dailyTripSeries.days.map((d) => (
                    <TableRow key={d.date}>
                      <TableCell className="font-medium">{d.date}</TableCell>
                      <TableCell className="money-tabular text-right">
                        {d.count}
                      </TableCell>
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

      {/* Payer, Native Currency & FX Provenance Tables */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-border bg-card shadow-none">
          <CardHeader>
            <CardTitle>Chi theo người thanh toán</CardTitle>
            <CardDescription>
              Phân biệt rõ thành viên và người ngoài chuyến đi.
            </CardDescription>
          </CardHeader>
          <CardContent className="voyara-table-region">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Người chi</TableHead>
                  <TableHead scope="col" className="text-right">
                    Tỷ trọng
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Quy đổi ({homeCode})
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.byPayer.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center text-muted-foreground">
                      Chưa có dữ liệu
                    </TableCell>
                  </TableRow>
                ) : (
                  report.byPayer.map((p) => (
                    <TableRow key={p.payerKey}>
                      <TableCell className="font-medium">
                        {p.displayName}{" "}
                        {p.payerKind === "external" && (
                          <Badge variant="outline" className="ml-1 text-xs">
                            Tên ngoài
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

        <Card className="border-border bg-card shadow-none">
          <CardHeader>
            <CardTitle>Chi theo tiền tệ gốc thanh toán</CardTitle>
            <CardDescription>
              Giữ nguyên tổng từng loại tiền gốc và đối chiếu giá trị {homeCode}.
            </CardDescription>
          </CardHeader>
          <CardContent className="voyara-table-region">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Mã tiền</TableHead>
                  <TableHead scope="col" className="text-right">
                    Tổng nguyên tệ
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Quy đổi ({homeCode})
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.byCurrency.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center text-muted-foreground">
                      Chưa có dữ liệu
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

      {/* FX Source Breakdown + Period Comparison */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-border bg-card shadow-none">
          <CardHeader>
            <CardTitle>Nguồn tỉ giá quy đổi</CardTitle>
          </CardHeader>
          <CardContent className="voyara-table-region">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Phương thức</TableHead>
                  <TableHead scope="col" className="text-right">
                    Số khoản
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Tổng ({homeCode})
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.byFxMode.map((fx) => (
                  <TableRow key={fx.fxMode}>
                    <TableCell className="font-medium">
                      {FX_MODE_NAMES_VI[fx.fxMode] ?? fx.fxMode}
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

        <Card className="border-border bg-card shadow-none">
          <CardHeader>
            <CardTitle>So sánh 2 giai đoạn ngày</CardTitle>
            <CardDescription>
              Đối chiếu mức chi giữa hai khoảng ngày tùy chọn.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="flex flex-col gap-1">
                <Label htmlFor="cmp-1-from">Kỳ 1 từ ngày</Label>
                <Input
                  id="cmp-1-from"
                  type="date"
                  value={cmpFirstFrom}
                  onChange={(e) => setCmpFirstFrom(e.target.value)}
                  className="min-h-11 text-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="cmp-1-to">đến ngày</Label>
                <Input
                  id="cmp-1-to"
                  type="date"
                  value={cmpFirstTo}
                  onChange={(e) => setCmpFirstTo(e.target.value)}
                  className="min-h-11 text-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="cmp-2-from">Kỳ 2 từ ngày</Label>
                <Input
                  id="cmp-2-from"
                  type="date"
                  value={cmpSecondFrom}
                  onChange={(e) => setCmpSecondFrom(e.target.value)}
                  className="min-h-11 text-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="cmp-2-to">đến ngày</Label>
                <Input
                  id="cmp-2-to"
                  type="date"
                  value={cmpSecondTo}
                  onChange={(e) => setCmpSecondTo(e.target.value)}
                  className="min-h-11 text-sm"
                />
              </div>
            </div>

            <Button
              type="button"
              variant="secondary"
              disabled={loading}
              onClick={() => void fetchAnalytics(true)}
              className="min-h-11 w-fit"
            >
              So sánh hai kỳ
            </Button>

            {report.comparison && (
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/60 p-3.5 text-sm">
                <div>
                  <span className="block text-xs text-muted-foreground">
                    Kỳ 1 ({report.comparison.firstCount} khoản)
                  </span>
                  <MoneyDisplay
                    minor={report.comparison.firstTotalHomeMinor}
                    currencyCode={homeCode}
                  />
                </div>
                <div>
                  <span className="block text-xs text-muted-foreground">
                    Kỳ 2 ({report.comparison.secondCount} khoản)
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
      </div>

      {/* Largest Expenses */}
      {report.largestExpenses.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[1.375rem] leading-[1.875rem] font-semibold text-foreground">
            Khoản chi lớn nhất
          </h2>
          <div className="flex flex-col gap-2.5">
            {report.largestExpenses.map((exp) => (
              <ExpenseRow
                key={exp.id}
                expense={exp}
                href={`/s/${encodeURIComponent(spaceId)}/expenses/${encodeURIComponent(exp.id)}`}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
