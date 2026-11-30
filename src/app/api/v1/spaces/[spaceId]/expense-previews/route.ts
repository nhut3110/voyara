import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { previewExpenseForSpace } from "@/server/ledger/service";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const previewSchema = z
  .object({
    foreign_currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
    amount_foreign_minor: z.string().regex(/^\d+$/),
    expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    fx_input: z
      .object({
        mode: z.enum(["home_paid", "manual_rate", "api_quote", "identity"]),
        home_paid_minor: z.string().nullable().optional(),
        rate_home_per_foreign: z.string().nullable().optional(),
        quote_id: z.string().nullable().optional(),
        accept_stale: z.boolean().optional(),
      })
      .strict(),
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
    const validated = previewSchema.safeParse(parsed);
    if (!validated.success) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Dữ liệu xem trước quy đổi không hợp lệ.",
        status: 422,
      });
    }

    const preview = await previewExpenseForSpace({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      foreignCurrency: validated.data.foreign_currency.toUpperCase(),
      amountForeignMinor: validated.data.amount_foreign_minor,
      expenseDate: validated.data.expense_date,
      fxInputWire: validated.data.fx_input,
    });

    return jsonSuccess({ preview }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
