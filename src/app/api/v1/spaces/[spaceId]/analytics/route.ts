import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getSpaceAnalyticsReport } from "@/server/analytics/service";
import type { ExpenseStage, FxMode } from "@/lib/money";
import { createRequestId, jsonError, jsonSuccess } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId } = await context.params;
    const sp = new URL(request.url).searchParams;

    const splitParam = (name: string) =>
      sp
        .get(name)
        ?.split(",")
        .map((s) => s.trim())
        .filter(Boolean);

    const compare =
      sp.get("first_from") &&
      sp.get("first_to") &&
      sp.get("second_from") &&
      sp.get("second_to")
        ? {
            firstFrom: sp.get("first_from")!,
            firstTo: sp.get("first_to")!,
            secondFrom: sp.get("second_from")!,
            secondTo: sp.get("second_to")!,
          }
        : null;

    const report = await getSpaceAnalyticsReport({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      filters: {
        dateFrom: sp.get("date_from") || null,
        dateTo: sp.get("date_to") || null,
        categorySlugs: splitParam("category_slugs"),
        payerKeys: splitParam("payer_keys"),
        currencyCodes: splitParam("currency_codes"),
        fxModes: splitParam("fx_modes") as FxMode[] | undefined,
        creatorIds: splitParam("creator_ids"),
        expenseStages: sp.has("expense_stages")
          ? ((splitParam("expense_stages") as ExpenseStage[] | undefined) ?? [])
          : undefined,
      },
      compare,
    });

    return jsonSuccess({ analytics: report }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
