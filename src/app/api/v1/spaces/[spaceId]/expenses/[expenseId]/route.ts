import type { NextRequest } from "next/server";
import { scheduleSheetsSync } from "@/server/integrations/google-sheets/schedule";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import {
  deleteExpenseInSpace,
  getExpenseDetailForSpace,
  updateExpenseInSpace,
} from "@/server/ledger/service";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchExpenseSchema = z
  .object({
    expected_version: z.number().int().min(1),
    title: z.string().trim().min(1).max(120).optional(),
    category_slug: z.string().trim().min(1).max(80).optional(),
    expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    expense_stage: z
      .enum(["preparation", "during_trip", "after_trip"])
      .optional(),
    acknowledge_stage_date_mismatch: z.boolean().optional(),
    payer: z
      .object({
        kind: z.enum(["member", "external"]),
        member_user_id: z.string().nullable(),
        name: z.string().nullable(),
      })
      .strict()
      .nullable()
      .optional(),
    foreign_currency: z.string().trim().regex(/^[A-Za-z]{3}$/).optional(),
    amount_foreign_minor: z.string().regex(/^\d+$/).optional(),
    fx_input: z
      .object({
        mode: z.enum(["home_paid", "manual_rate", "api_quote", "identity"]),
        home_paid_minor: z.string().nullable().optional(),
        rate_home_per_foreign: z.string().nullable().optional(),
        quote_id: z.string().nullable().optional(),
        accept_stale: z.boolean().optional(),
      })
      .strict()
      .optional(),
    attachment_id: z.string().uuid().nullable().optional(),
    note: z.string().max(2500).nullable().optional(),
  })
  .strict();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; expenseId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId, expenseId } = await context.params;
    const expense = await getExpenseDetailForSpace({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      expenseId,
    });
    return jsonSuccess({ expense }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; expenseId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId, expenseId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 65_536);
    const validated = patchExpenseSchema.safeParse(parsed);
    if (!validated.success) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Dữ liệu chỉnh sửa khoản chi không hợp lệ.",
        status: 422,
      });
    }

    const expense = await updateExpenseInSpace({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      expenseId,
      input: validated.data,
    });
    scheduleSheetsSync();
    return jsonSuccess({ expense }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; expenseId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId, expenseId } = await context.params;
    const { parsed } = await readBoundedJsonBody<{ expected_version: number }>(
      request,
      4096
    );
    const deleted = await deleteExpenseInSpace({
      accessToken: session.accessToken,
      spaceId,
      expenseId,
      expectedVersion: parsed.expected_version,
    });
    scheduleSheetsSync();
    return jsonSuccess({ deleted }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export const maxDuration = 60;
