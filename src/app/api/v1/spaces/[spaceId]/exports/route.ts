import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { createAuthorizedCsvExport } from "@/server/analytics/service";
import type { ExpenseStage, FxMode } from "@/lib/money";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const exportRequestSchema = z
  .object({
    include_notes: z.boolean().default(false),
    include_bom: z.boolean().default(true),
    date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    category_slugs: z.array(z.string()).max(44).optional(),
    payer_keys: z.array(z.string()).max(50).optional(),
    currency_codes: z.array(z.string()).max(20).optional(),
    fx_modes: z
      .array(z.enum(["home_paid", "manual_rate", "api_quote", "identity"]))
      .optional(),
    expense_stages: z
      .array(z.enum(["preparation", "during_trip", "after_trip"]))
      .min(1)
      .nullable()
      .optional(),
  })
  .strict();

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 16_384);
    const validated = exportRequestSchema.safeParse(parsed ?? {});
    if (!validated.success) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Bộ lọc xuất CSV không hợp lệ.",
        status: 422,
      });
    }

    const d = validated.data;
    const created = await createAuthorizedCsvExport({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      includeNotes: d.include_notes,
      includeBom: d.include_bom,
      filters: {
        dateFrom: d.date_from ?? null,
        dateTo: d.date_to ?? null,
        categorySlugs: d.category_slugs,
        payerKeys: d.payer_keys,
        currencyCodes: d.currency_codes,
        fxModes: d.fx_modes as FxMode[] | undefined,
        expenseStages: (d.expense_stages as ExpenseStage[] | null | undefined) ?? undefined,
      },
    });

    return jsonSuccess(
      {
        ...created,
        download_url: `/api/v1/spaces/${spaceId}/exports/${created.export_id}/download`,
      },
      { status: 201, requestId }
    );
  } catch (err) {
    return jsonError(err, requestId);
  }
}
