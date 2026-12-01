import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowUpRight,
  Calendar,
  ChevronRight,
  Flame,
  Layers,
  Plus,
  ReceiptText,
  Sparkles,
  Users,
} from "lucide-react";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getSpaceAnalyticsReport } from "@/server/analytics/service";
import { listExpensesForSpace } from "@/server/ledger/service";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MoneyDisplay } from "@/components/shared/money-display";
import { ExpenseRow } from "@/components/shared/expense-row";
import { Reveal } from "@/components/motion/reveal";
import { getServerI18n } from "@/i18n/server";

function shortRange(start: string, end: string) {
  const fmt = (iso: string) => {
    const p = iso.split("-");
    return p.length === 3 ? `${p[2]}/${p[1]}` : iso;
  };
  return `${fmt(start)} – ${fmt(end)}`;
}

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

  const [{ t }, { t: tCommon }] = await Promise.all([
    getServerI18n("overview"),
    getServerI18n("common"),
  ]);

  const canWrite = space.role !== "viewer" && space.status === "active";
  const baseHref = `/s/${encodeURIComponent(space.id)}`;
  const pctNum = analytics.budget.usedPercent
    ? Math.min(100, Math.max(0, Number(analytics.budget.usedPercent)))
    : null;

  return (
    <Reveal className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12 lg:items-start">
      {/* LEFT BENTO COLUMN (7 cols on Desktop): Hero Travel Wallet Pass + Recent Stream */}
      <div className="flex flex-col gap-4 sm:gap-5 lg:col-span-7">
        {/* Liquid Glass Wallet Pass Hero */}
        <section
          data-reveal
          className="liquid-glass liquid-interactive rounded-3xl p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="liquid-pill font-code inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
                <Calendar className="size-3 text-primary" aria-hidden="true" />
                {shortRange(space.start_date, space.end_date)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Users className="size-3.5" aria-hidden="true" />
                <span className="font-code">{space.members.length}</span>
              </span>
            </div>

            {analytics.budget.usedPercent && (
              <Badge
                variant={analytics.budget.overBudget ? "destructive" : "secondary"}
                className="font-code"
              >
                {analytics.budget.usedPercent}%
              </Badge>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-xs font-medium text-muted-foreground">
                {t("spentLabel")}
              </h1>
              <div className="mt-1">
                <MoneyDisplay
                  minor={analytics.wholeSpace.totalHomeMinor}
                  currencyCode={space.home_currency_code}
                  variant="hero"
                />
              </div>
            </div>

            {canWrite && (
              <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
                <Button asChild className="rounded-full px-4 shadow-md">
                  <Link href={`${baseHref}/expenses/new`}>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>{t("addExpense")}</span>
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="secondary"
                  className="liquid-pill rounded-full border-0 px-4 text-foreground"
                >
                  <Link href={`${baseHref}/assistant`}>
                    <Sparkles
                      className="size-4 text-primary"
                      aria-hidden="true"
                    />
                    <span>{t("logWithAi")}</span>
                  </Link>
                </Button>
              </div>
            )}
          </div>

          {/* Budget Progress Gauge */}
          {analytics.budget.budgetHomeMinor &&
          analytics.budget.remainingHomeMinor !== null ? (
            <div className="mt-5 flex flex-col gap-2 border-t border-dashed border-border pt-4">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted/90">
                <div
                  className={
                    analytics.budget.overBudget
                      ? "h-full rounded-full bg-destructive transition-all duration-500"
                      : pctNum !== null && pctNum >= 85
                        ? "h-full rounded-full bg-warning-foreground transition-all duration-500"
                        : "h-full rounded-full bg-primary transition-all duration-500"
                  }
                  style={{ width: `${pctNum ?? 0}%` }}
                />
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs">
                <span className="text-muted-foreground">
                  <MoneyDisplay
                    minor={
                      analytics.budget.overBudget
                        ? analytics.budget.remainingHomeMinor.replace("-", "")
                        : analytics.budget.remainingHomeMinor
                    }
                    currencyCode={space.home_currency_code}
                    variant="inline"
                    prefix={analytics.budget.overBudget ? "−" : undefined}
                    className={
                      analytics.budget.overBudget
                        ? "text-destructive"
                        : "text-foreground"
                    }
                  />
                </span>
                {analytics.budget.dailyGuideHomeMinor && (
                  <span className="text-muted-foreground">
                    <MoneyDisplay
                      minor={analytics.budget.dailyGuideHomeMinor}
                      currencyCode={space.home_currency_code}
                      variant="inline"
                      className="text-foreground"
                    />
                    <span className="font-code ml-1 text-[11px]">
                      /d ({analytics.budget.remainingDaysIncludingToday}d)
                    </span>
                  </span>
                )}
              </div>
            </div>
          ) : (
            space.role === "owner" && (
              <div className="mt-4 border-t border-dashed border-border pt-3">
                <Link
                  href={`${baseHref}/settings`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <span>{t("setBudgetCta")}</span>
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            )
          )}
        </section>

        {/* Live Recent Expenses Stream */}
        <section
          data-reveal
          aria-labelledby="recent-expenses-heading"
          className="flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between gap-2 px-1">
            <h2
              id="recent-expenses-heading"
              className="text-base font-semibold tracking-tight text-foreground"
            >
              {t("recentTitle")}
              {analytics.wholeSpace.expenseCount > 0 && (
                <span className="font-code ml-1.5 text-xs font-normal text-muted-foreground">
                  ({analytics.wholeSpace.expenseCount})
                </span>
              )}
            </h2>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="gap-1 rounded-full px-2.5 text-xs text-primary"
            >
              <Link href={`${baseHref}/expenses`}>
                <span>{t("viewAll")}</span>
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          {recentExpenses.items.length === 0 ? (
            <div className="liquid-card flex flex-col items-center justify-center gap-3 rounded-3xl px-5 py-10 text-center">
              <div className="liquid-pill flex size-11 items-center justify-center rounded-2xl text-primary">
                <ReceiptText className="size-5" aria-hidden="true" />
              </div>
              <div className="max-w-xs space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {t("emptyTitle")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("emptyDesc")}
                </p>
              </div>
              {canWrite && (
                <Button asChild size="sm" className="mt-1 rounded-full px-4">
                  <Link href={`${baseHref}/expenses/new`}>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>{t("addExpense")}</span>
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            <div className="liquid-card divide-y divide-hairline overflow-hidden rounded-[20px]">
              {recentExpenses.items.map((exp) => (
                <ExpenseRow
                  key={exp.id}
                  expense={exp}
                  variant="list"
                  href={`${baseHref}/expenses/${encodeURIComponent(exp.id)}`}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* RIGHT BENTO COLUMN (5 cols on Desktop): Pace Tile + 3-Stage Bento + AI Copilot Card */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
        {/* Daily Pace & Transaction Count Bento */}
        <section
          data-reveal
          className="liquid-card flex flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Flame className="size-4 text-primary" aria-hidden="true" />
              {t("paceTitle")}
            </span>
            <span className="font-code text-xs text-muted-foreground">
              {t("txCount", { count: analytics.wholeSpace.expenseCount })}
            </span>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("dailyAvg")}</p>
            <MoneyDisplay
              minor={analytics.dailyTripSeries.dailyAverageMinor}
              currencyCode={space.home_currency_code}
              variant="row"
              className="mt-0.5 text-xl font-bold"
            />
          </div>
        </section>

        {/* 3-Stage Breakdown Bento */}
        <section
          data-reveal
          className="liquid-card flex flex-col gap-3 rounded-3xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Layers className="size-4 text-primary" aria-hidden="true" />
              {t("stageTitle")}
            </span>
            <Link
              href={`${baseHref}/analytics`}
              className="inline-flex items-center gap-0.5 text-xs font-medium text-primary hover:underline"
            >
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="divide-y divide-hairline">
            {(
              [
                [tCommon("stagePrep"), analytics.wholeSpace.byStage.preparation],
                [tCommon("stageDuring"), analytics.wholeSpace.byStage.during_trip],
                [tCommon("stageAfter"), analytics.wholeSpace.byStage.after_trip],
              ] as const
            ).map(([label, minor]) => (
              <div
                key={label}
                className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0 text-xs sm:text-sm"
              >
                <span className="text-muted-foreground">{label}</span>
                <MoneyDisplay
                  minor={minor}
                  currencyCode={space.home_currency_code}
                  variant="subtle"
                  className="font-semibold text-foreground"
                />
              </div>
            ))}
          </div>
        </section>

        {/* Frosted AI Quick Log Bento */}
        {canWrite && (
          <section
            data-reveal
            className="liquid-glass liquid-interactive flex flex-col gap-3 rounded-3xl p-4 sm:col-span-2 sm:p-5 lg:col-span-1"
          >
            <div className="flex items-center gap-2">
              <span className="liquid-pill flex size-8 items-center justify-center rounded-xl text-primary">
                <Sparkles className="size-4" aria-hidden="true" />
              </span>
              <h3 className="text-sm font-semibold text-foreground">
                {t("aiQuickTitle")}
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t("aiQuickDesc")}
            </p>
            <Button
              asChild
              size="sm"
              variant="secondary"
              className="w-fit rounded-full px-4"
            >
              <Link href={`${baseHref}/assistant`}>
                <span>{t("aiQuickCta")}</span>
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </section>
        )}
      </div>
    </Reveal>
  );
}
