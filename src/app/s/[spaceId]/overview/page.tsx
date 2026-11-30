import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  Plus,
  Sparkles,
  BarChart3,
  ReceiptText,
  Users,
  Calendar,
} from "lucide-react";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getSpaceAnalyticsReport } from "@/server/analytics/service";
import { listExpensesForSpace } from "@/server/ledger/service";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { MoneyDisplay } from "@/components/shared/money-display";
import { MetricCard } from "@/components/shared/metric-card";
import { ExpenseRow } from "@/components/shared/expense-row";

export default async function SpaceOverviewPage({
  params,
}: {
  params: Promise<{ spaceId: string }>;
}) {
  const { spaceId } = await params;
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect(`/sign-in?next=${encodeURIComponent(`/s/${spaceId}/overview`)}`);
  }

  let space, analytics, recentExpenses;
  try {
    [space, analytics, recentExpenses] = await Promise.all([
      getAuthorizedSpaceDetail({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
      }),
      getSpaceAnalyticsReport({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
        filters: {},
      }),
      listExpensesForSpace({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
        filters: { limit: 8 },
      }),
    ]);
  } catch {
    notFound();
  }

  const canWrite = space.role !== "viewer" && space.status === "active";
  const baseHref = `/s/${encodeURIComponent(space.id)}`;

  return (
    <div className="flex flex-col gap-8">
      {/* Editorial Hero Summary */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-7">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Calendar className="size-3.5" aria-hidden="true" />
                {space.start_date} → {space.end_date}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Users className="size-3.5" aria-hidden="true" />
                {space.members.length} thành viên
              </span>
              <span aria-hidden="true">·</span>
              <span>Múi giờ {space.timezone}</span>
            </div>

            <h1 className="text-sm font-medium text-muted-foreground">
              Tổng chi toàn hành trình ({space.home_currency_code})
            </h1>
            <MoneyDisplay
              minor={analytics.wholeSpace.totalHomeMinor}
              currencyCode={space.home_currency_code}
              variant="hero"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canWrite && (
              <>
                <Button asChild className="min-h-11 gap-2 px-5">
                  <Link href={`${baseHref}/expenses/new`}>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Thêm khoản chi</span>
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="secondary"
                  className="min-h-11 gap-2 px-4"
                >
                  <Link href={`${baseHref}/assistant`}>
                    <Sparkles className="size-4" aria-hidden="true" />
                    <span>Ghi nhanh bằng lời</span>
                  </Link>
                </Button>
              </>
            )}
            <Button
              asChild
              variant="outline"
              className="min-h-11 gap-2 border-input bg-card px-4"
            >
              <Link href={`${baseHref}/analytics`}>
                <BarChart3 className="size-4" aria-hidden="true" />
                <span>Xem thống kê</span>
              </Link>
            </Button>
          </div>
        </div>

        {/* 3 Stage Breakdown */}
        <div className="mt-6 grid gap-3 border-t border-border pt-5 sm:grid-cols-3">
          <div className="rounded-xl bg-muted/60 p-3.5">
            <span className="text-xs font-medium text-muted-foreground">
              Chuẩn bị trước chuyến
            </span>
            <div className="mt-1">
              <MoneyDisplay
                minor={analytics.wholeSpace.byStage.preparation}
                currencyCode={space.home_currency_code}
                variant="row"
              />
            </div>
          </div>
          <div className="rounded-xl bg-muted/60 p-3.5">
            <span className="text-xs font-medium text-muted-foreground">
              Trong chuyến đi
            </span>
            <div className="mt-1">
              <MoneyDisplay
                minor={analytics.wholeSpace.byStage.during_trip}
                currencyCode={space.home_currency_code}
                variant="row"
              />
            </div>
          </div>
          <div className="rounded-xl bg-muted/60 p-3.5">
            <span className="text-xs font-medium text-muted-foreground">
              Sau chuyến đi
            </span>
            <div className="mt-1">
              <MoneyDisplay
                minor={analytics.wholeSpace.byStage.after_trip}
                currencyCode={space.home_currency_code}
                variant="row"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Budget & Pace Metrics */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          label="Ngân sách chuyến đi"
          badge={
            analytics.budget.usedPercent ? (
              <Badge
                className={
                  analytics.budget.overBudget
                    ? "bg-destructive text-destructive-foreground"
                    : "bg-secondary text-secondary-foreground"
                }
              >
                Đã dùng {analytics.budget.usedPercent}%
              </Badge>
            ) : undefined
          }
          value={
            analytics.budget.budgetHomeMinor ? (
              <MoneyDisplay
                minor={analytics.budget.budgetHomeMinor}
                currencyCode={space.home_currency_code}
                variant="row"
              />
            ) : (
              <span className="text-base font-medium text-muted-foreground">
                Chưa đặt ngân sách
              </span>
            )
          }
          sublabel={
            analytics.budget.remainingHomeMinor !== null ? (
              <span>
                {analytics.budget.overBudget ? "Vượt ngân sách: " : "Còn lại: "}
                <MoneyDisplay
                  minor={
                    analytics.budget.overBudget
                      ? analytics.budget.remainingHomeMinor.replace("-", "")
                      : analytics.budget.remainingHomeMinor
                  }
                  currencyCode={space.home_currency_code}
                  variant="inline"
                  className={
                    analytics.budget.overBudget ? "text-destructive" : undefined
                  }
                />
              </span>
            ) : (
              "Chủ sở hữu có thể đặt ngân sách trong mục Cài đặt."
            )
          }
        />

        <MetricCard
          label="Nhịp chi trung bình (Trong chuyến đi)"
          value={
            <MoneyDisplay
              minor={analytics.dailyTripSeries.dailyAverageMinor}
              currencyCode={space.home_currency_code}
              variant="row"
            />
          }
          sublabel={`Tính riêng ${analytics.budget.tripLengthDays} ngày lịch trình (${space.start_date} → ${space.end_date}), không gộp vé chuẩn bị.`}
        />

        <MetricCard
          label="Định mức gợi ý mỗi ngày còn lại"
          value={
            analytics.budget.dailyGuideHomeMinor ? (
              <MoneyDisplay
                minor={analytics.budget.dailyGuideHomeMinor}
                currencyCode={space.home_currency_code}
                variant="row"
              />
            ) : (
              <span className="text-base font-medium text-muted-foreground">
                {analytics.budget.overBudget
                  ? "Đã vượt ngân sách"
                  : "Không áp dụng"}
              </span>
            )
          }
          sublabel={`Còn ${analytics.budget.remainingDaysIncludingToday} ngày tính cả hôm nay.`}
        />
      </section>

      {/* Recent Expenses */}
      <section aria-labelledby="recent-expenses-heading" className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="recent-expenses-heading"
            className="text-[1.375rem] leading-[1.875rem] font-semibold text-foreground"
          >
            Khoản chi gần đây ({analytics.wholeSpace.expenseCount})
          </h2>
          <Button asChild variant="ghost" size="sm" className="min-h-11">
            <Link href={`${baseHref}/expenses`}>Xem tất cả</Link>
          </Button>
        </div>

        {recentExpenses.items.length === 0 ? (
          <Card className="border-border bg-card shadow-none">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <ReceiptText
                className="size-8 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-base font-medium text-foreground">
                Chưa có khoản chi nào trong chuyến đi này
              </p>
              <p className="max-w-md text-sm text-muted-foreground">
                Ghi lại vé máy bay chuẩn bị trước hoặc khoản chi đầu tiên tại điểm đến để mở bảng theo dõi.
              </p>
              {canWrite && (
                <Button asChild className="mt-1 min-h-11 gap-2">
                  <Link href={`${baseHref}/expenses/new`}>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Thêm khoản chi đầu tiên</span>
                  </Link>
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {recentExpenses.items.map((exp) => (
              <ExpenseRow
                key={exp.id}
                expense={exp}
                href={`${baseHref}/expenses/${encodeURIComponent(exp.id)}`}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
