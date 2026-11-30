import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { resolveScopedFxQuoteForSpace } from "@/server/fx/frankfurter";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fxQuoteRequestSchema = z
  .object({
    foreign_currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
    expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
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
    const { parsed } = await readBoundedJsonBody(request, 8192);
    const validated = fxQuoteRequestSchema.safeParse(parsed);
    if (!validated.success) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Yêu cầu lấy tỉ giá không hợp lệ.",
        status: 422,
      });
    }

    const quote = await resolveScopedFxQuoteForSpace({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      foreignCurrency: validated.data.foreign_currency.toUpperCase(),
      expenseDate: validated.data.expense_date,
    });

    return jsonSuccess({ quote: {
      ...quote,
      base_currency: quote.base_code,
      quote_currency: quote.quote_code,
      requested_date: validated.data.expense_date,
      stale_confirmation_required: quote.stale_acceptance_required,
    } }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
