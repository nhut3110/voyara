import type { NextRequest } from "next/server";
import { z } from "zod";
import { batchRowSchema, MAX_EXPENSE_BATCH } from "@/lib/expense-import";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { createExpenseBatch } from "@/server/ledger/batch";
import { scheduleSheetsSync } from "@/server/integrations/google-sheets/schedule";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
  requireIdempotencyKey,
} from "@/server/http/api-response";
const schema = z
  .object({ rows: z.array(batchRowSchema).min(1).max(MAX_EXPENSE_BATCH) })
  .strict();
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> },
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 131072);
    const result = schema.safeParse(parsed);
    if (!result.success)
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Kiểm tra các khoản chi trước khi lưu.",
        status: 422,
        fieldErrors: Object.fromEntries(
          result.error.issues.map((issue) => [
            issue.path.join("."),
            issue.message,
          ]),
        ),
      });
    const created = await createExpenseBatch({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      idempotencyKey: requireIdempotencyKey(request),
      rows: result.data.rows,
    });
    scheduleSheetsSync();
    return jsonSuccess(created, { requestId, status: 201 });
  } catch (error) {
    return jsonError(error, requestId);
  }
}
