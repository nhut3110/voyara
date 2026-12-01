"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { SpacePresence } from "@/components/shared/space-collaboration";
import { SpaceContentSkeleton } from "@/components/shared/space-navigation";
import { OverviewContent } from "@/app/s/[spaceId]/overview/overview-content";
import { ExpenseDetailClient } from "@/app/s/[spaceId]/expenses/[expenseId]/expense-detail-client";
import { ExpenseEntry } from "@/features/expenses/components/expense-entry";
import { ExpensesListClient } from "@/app/s/[spaceId]/expenses/expenses-list-client";
import { AnalyticsClient } from "@/app/s/[spaceId]/analytics/analytics-client";
import { AssistantClient } from "@/app/s/[spaceId]/assistant/assistant-client";
import { SpaceSettingsClient } from "@/app/s/[spaceId]/settings/settings-client";
import { useAppTranslations } from "@/i18n/client";
import { spaceSectionOptions } from "@/lib/space-section-query";
import { ClientApiError } from "@/lib/api-client";
import type { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import type { getSpaceAnalyticsReport } from "@/server/analytics/service";
import type { listExpensesForSpace } from "@/server/ledger/service";

type Space = Awaited<ReturnType<typeof getAuthorizedSpaceDetail>>;
type ExpenseResult = Awaited<ReturnType<typeof listExpensesForSpace>>;
type Report = Awaited<ReturnType<typeof getSpaceAnalyticsReport>>;
type Section = "overview" | "expenses" | "analytics" | "assistant" | "settings" | "expense-new" | "expense-detail";
type Dashboard = { frequentCategories?: string[]; userId: string; space: Space; section: Section; analytics: Report; recentExpenses: ExpenseResult; initialPage: ExpenseResult; validStage: React.ComponentProps<typeof ExpensesListClient>["initialStage"] | null; category: string; currency: string; query: string; initialReport: Report; initialStatus: React.ComponentProps<typeof AssistantClient>["initialStatus"]; conversations: React.ComponentProps<typeof AssistantClient>["initialConversations"]; aiSettings: React.ComponentProps<typeof SpaceSettingsClient>["initialAiSettings"]; sheetsStatus: React.ComponentProps<typeof SpaceSettingsClient>["initialSheetsStatus"]; reauthValidUntil: number | null; today: string; expense: React.ComponentProps<typeof ExpenseDetailClient>["expense"] };

export function SpaceSections({ userId, spaceId, section, expenseId }: { userId: string; spaceId: string; section: Section; expenseId?: string }) {
  const params = useSearchParams();
  const filter = section === "expenses" ? new URLSearchParams([...params.entries()].filter(([key]) => ["stage", "category", "currency", "q"].includes(key))).toString() : section === "expense-detail" && expenseId ? new URLSearchParams({ expense_id: expenseId }).toString() : "";
  const t = useAppTranslations("expenses");
  const ta = useAppTranslations("analytics");
  const ts = useAppTranslations("settings");
  const query = useQuery(spaceSectionOptions<Dashboard>(userId, spaceId, section, filter));
  const [reauthNow, setReauthNow] = React.useState(Date.now);
  React.useEffect(() => {
    const expiry = query.data?.reauthValidUntil;
    if (!expiry) return;
    const delay = Math.max(0, expiry - Date.now());
    const timer = window.setTimeout(() => setReauthNow(Date.now()), Math.min(delay + 1, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [query.data?.reauthValidUntil]);
  if (query.error instanceof ClientApiError && [401, 403, 404].includes(query.error.status)) return <div role="alert" className="p-4">{query.error.status === 401 ? <a href="/sign-in">Sign in / Đăng nhập</a> : "This trip is unavailable / Chuyến đi không còn khả dụng."}</div>;
  if (!query.data) return query.isError ? <div role="alert" className="space-y-3"><p>Unable to load / Chưa tải được nội dung.</p><Button onClick={() => void query.refetch()}>Retry / Thử lại</Button></div> : <SpaceContentSkeleton kind={section} />;
  const d = query.data;
  if (section === "expense-new") return <div className="mx-auto flex max-w-[600px] flex-col gap-4"><h1 className="text-xl font-bold sm:text-2xl">{t("newTitle")}</h1><ExpenseEntry frequentCategories={d.frequentCategories} space={d.space} actorUserId={userId} todayInSpaceTimezone={d.today} /></div>;
  if (section === "expense-detail") return <ExpenseDetailClient space={d.space} expense={d.expense} actorUserId={userId} todayInSpaceTimezone={d.today} />;
  if (section === "overview") return <OverviewContent space={d.space} analytics={d.analytics} recentExpenses={d.recentExpenses} />;
  if (section === "expenses") {
    const canWrite = d.space.role !== "viewer" && d.space.status === "active";
    return <div className="mx-auto flex max-w-4xl flex-col gap-4"><div className="flex items-center justify-between gap-3"><h1 className="text-xl font-bold sm:text-2xl">{t("title")}</h1><div className="flex shrink-0 items-center gap-2"><SpacePresence />{canWrite && <Button asChild size="sm" className="gap-1.5 rounded-xl"><Link href={`/s/${encodeURIComponent(spaceId)}/expenses/new`}><Plus className="size-4" />{t("addBtn")}</Link></Button>}</div></div><ExpensesListClient spaceId={spaceId} homeCurrencyCode={d.space.home_currency_code} usedCurrencies={Array.from(new Set([d.space.home_currency_code, d.space.default_currency_code, ...d.space.trip_currencies, ...d.space.used_currencies]))} initialItems={d.initialPage.items} initialNextCursor={d.initialPage.next_cursor} initialStage={d.validStage ?? "all"} initialCategory={d.category} initialCurrency={d.currency} initialQuery={d.query} canWrite={canWrite} /></div>;
  }
  if (section === "analytics") return <div className="mx-auto flex max-w-4xl flex-col gap-4"><h1 className="text-xl font-bold sm:text-2xl">{ta("title")}</h1><AnalyticsClient spaceId={spaceId} initialReport={d.initialReport} /></div>;
  if (section === "assistant") return <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col"><AssistantClient spaceId={spaceId} homeCurrencyCode={d.space.home_currency_code} role={d.space.role} initialStatus={d.initialStatus} initialConversations={d.conversations} /></div>;
  return <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-4 sm:gap-5"><h1 className="text-xl font-bold sm:text-2xl">{ts("title")}</h1><SpaceSettingsClient space={d.space} actorUserId={userId} isRecentReauth={Boolean(d.reauthValidUntil && d.reauthValidUntil > reauthNow)} initialAiSettings={d.aiSettings} initialSheetsStatus={d.sheetsStatus} /></div>;
}
