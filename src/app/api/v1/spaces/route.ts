import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import {
  createSpaceForUser,
  listSpacesForUser,
} from "@/server/spaces/service";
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

const createSpaceSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().max(2000).nullable().optional(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timezone: z.string().trim().min(2).max(100),
    home_currency_code: z.string().trim().regex(/^[A-Za-z]{3}$/),
    trip_currency_codes: z
      .array(z.string().trim().regex(/^[A-Za-z]{3}$/))
      .min(1)
      .max(10),
    default_currency_code: z.string().trim().regex(/^[A-Za-z]{3}$/),
    budget_home_minor: z
      .string()
      .regex(/^\d+$/)
      .nullable()
      .optional(),
    destinations: z
      .array(
        z.object({
          country_code: z.string().trim().regex(/^[A-Za-z]{2}$/),
          city_label: z.string().max(120).nullable().optional(),
        })
      )
      .max(10)
      .optional(),
  })
  .strict();

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    const result = await listSpacesForUser({
      accessToken: session.accessToken,
      userId: session.userId,
    });
    return jsonSuccess(result, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function POST(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const idempotencyKey = requireIdempotencyKey(request);
    const { parsed, rawBody } = await readBoundedJsonBody(request, 65_536);
    const validated = createSpaceSchema.safeParse(parsed);
    if (!validated.success) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Thông tin khởi tạo space chưa hợp lệ.",
        status: 422,
      });
    }

    const created = await createSpaceForUser({
      accessToken: session.accessToken,
      idempotencyKey,
      rawPayloadForHash: rawBody,
      input: validated.data,
    });

    return jsonSuccess({ space: created }, { status: 201, requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
