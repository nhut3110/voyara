import type { NextRequest } from "next/server";
import { scheduleSheetsSync } from "@/server/integrations/google-sheets/schedule";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import {
  createExpenseInSpace,
  listExpensesForSpace,
} from "@/server/ledger/service";
import type { ExpenseStage, FxMode } from "@/lib/money";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
  requireIdempotencyKey,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createExpenseSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    category_slug: z.string().trim().min(1).max(80),
    expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expense_stage: z.enum(["preparation", "during_trip", "after_trip"]),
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
    foreign_currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
    amount_foreign_minor: z.string().regex(/^\d+$/),
    fx_input: z
      .object({
        mode: z.enum(["home_paid", "manual_rate", "api_quote", "identity"]),
        home_paid_minor: z.string().nullable().optional(),
        rate_home_per_foreign: z.string().nullable().optional(),
        quote_id: z.string().nullable().optional(),
        accept_stale: z.boolean().optional(),
      })
      .strict(),
    attachment_id: z.string().uuid().nullable().optional(),
    note: z.string().max(2500).nullable().optional(),
  })
  .strict();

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

    const stagesParam = sp.has("expense_stages")
      ? (splitParam("expense_stages") as ExpenseStage[] | undefined) ?? []
      : undefined;

    const data = await listExpensesForSpace({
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
        expenseStages: stagesParam,
        query: sp.get("q") || null,
        limit: sp.get("limit") ? Number(sp.get("limit")) : 30,
        cursor: sp.get("cursor") || null,
      },
    });

    return jsonSuccess(data, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const idempotencyKey = requireIdempotencyKey(request);
    const { spaceId } = await context.params;
    const { parsed, rawBody } = await readBoundedJsonBody(request, 65_536);

    const validated = createExpenseSchema.safeParse(parsed);
    if (!validated.success) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Thông tin khoản chi không hợp lệ hoặc chứa trường không được phép.",
        status: 422,
      });
    }

    const expense = await createExpenseInSpace({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      idempotencyKey,
      rawPayloadForHash: rawBody,
      input: validated.data,
    });

    scheduleSheetsSync();
    return jsonSuccess({ expense }, { status: 201, requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export const maxDuration = 60;
