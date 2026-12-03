import { publicAiStatus } from "@/server/ai/provider-privacy";
import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getSpaceAnalyticsReport } from "@/server/analytics/service";
import { getExpenseDetailForSpace, listExpensesForSpace } from "@/server/ledger/service";
import { getTodayInTimezone } from "@/server/fx/frankfurter";
import { resolveSpaceAiStatus, getOwnerSpaceAiSettings } from "@/server/ai/settings";
import { listActorAiConversations, getActorAiConversationWithMessages } from "@/server/ai/assistant";
import { getOwnerGoogleSheetsStatus } from "@/server/integrations/google-sheets/service";
import { AppError, createRequestId, jsonError, jsonSuccess } from "@/server/http/api-response";
import type { ExpenseStage } from "@/lib/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest, context: { params: Promise<{ spaceId: string }> }) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId } = await context.params;
    const section = request.nextUrl.searchParams.get("section");
    if (!section || !["overview", "expenses", "analytics", "assistant", "settings", "expense-new", "expense-detail"].includes(section)) throw new AppError({ code: "VALIDATION_ERROR", message: "Invalid section", status: 400 });
    const base = { accessToken: session.accessToken, userId: session.userId, spaceId };
    const space = await getAuthorizedSpaceDetail(base);
    const baseData = { userId: session.userId, space };
    if (section === "expense-new") {
      if (space.role === "viewer" || space.status !== "active") throw new AppError({ code: "FORBIDDEN", message: "Cannot create an expense", status: 403 });
      const recent = await listExpensesForSpace({ ...base, filters: { limit: 100 } });
      const counts = new Map<string, number>();
      for (const item of recent.items) counts.set(item.category_slug, (counts.get(item.category_slug) ?? 0) + 1);
      const frequentCategories = [...counts].sort((a,b) => b[1]-a[1]).slice(0,6).map(([slug]) => slug);
      return jsonSuccess({ ...baseData, section, frequentCategories, today: getTodayInTimezone(space.timezone) }, { requestId });
    }
    if (section === "expense-detail") {
      const expenseId = request.nextUrl.searchParams.get("expense_id") || "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(expenseId)) throw new AppError({ code: "VALIDATION_ERROR", message: "Invalid expense", status: 400 });
      const expense = await getExpenseDetailForSpace({ ...base, expenseId });
      return jsonSuccess({ ...baseData, section, expense, today: getTodayInTimezone(space.timezone) }, { requestId });
    }
    if (section === "overview") {
      const [analytics, recentExpenses] = await Promise.all([getSpaceAnalyticsReport({ ...base, filters: {} }), listExpensesForSpace({ ...base, filters: { limit: 8 } })]);
      return jsonSuccess({ ...baseData, section, analytics, recentExpenses }, { requestId });
    }
    if (section === "expenses") {
      const sp = request.nextUrl.searchParams;
      const stage = sp.get("stage");
      const validStage = stage === "preparation" || stage === "during_trip" || stage === "after_trip" ? stage as ExpenseStage : null;
      const initialPage = await listExpensesForSpace({ ...base, filters: { limit: 40, expenseStages: validStage ? [validStage] : null, categorySlugs: sp.get("category") ? [sp.get("category")!] : undefined, currencyCodes: sp.get("currency") ? [sp.get("currency")!] : undefined, query: sp.get("q") || null } });
      return jsonSuccess({ ...baseData, section, initialPage, validStage, category: sp.get("category") || "all", currency: sp.get("currency") || "all", query: sp.get("q") || "" }, { requestId });
    }
    if (section === "analytics") return jsonSuccess({ ...baseData, section, initialReport: await getSpaceAnalyticsReport({ ...base, filters: {} }) }, { requestId });
    if (section === "assistant") {
      const snapshotStartedAt=Date.now();
      const [status, conversations] = await Promise.all([resolveSpaceAiStatus(base), listActorAiConversations(base)]);
      const initialStatus = publicAiStatus(status,{userId:session.userId,spaceId});
      const latestId = conversations[0]?.id;
      const initialConversation = latestId ? {id:latestId,data:await getActorAiConversationWithMessages({...base,conversationId:latestId}),loadedAt:snapshotStartedAt} : null;
      return jsonSuccess({ ...baseData, section, initialStatus, conversations, initialConversation }, { requestId });
    }
    const [aiSettings, sheetsStatus] = space.role === "owner" ? await Promise.all([getOwnerSpaceAiSettings(base), getOwnerGoogleSheetsStatus(base)]) : [null, null];
    // Actual writes always re-check recent authentication on the server.
    return jsonSuccess({ ...baseData, section, aiSettings, sheetsStatus }, { requestId });
  } catch (error) { return jsonError(error, requestId); }
}
