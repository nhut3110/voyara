import { scheduleSheetsSync } from "@/server/integrations/google-sheets/schedule";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { createUserSupabaseClient } from "@/server/db/supabase";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateSpaceSchema = z
  .object({
    expected_version: z.number().int().min(1),
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().max(2000).nullable().optional(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    timezone: z.string().trim().min(2).max(100).optional(),
    home_currency_code: z.string().regex(/^[A-Za-z]{3}$/).optional(),
    trip_currency_codes: z
      .array(z.string().regex(/^[A-Za-z]{3}$/))
      .min(1)
      .max(10)
      .optional(),
    default_currency_code: z.string().regex(/^[A-Za-z]{3}$/).optional(),
    budget_home_minor: z.string().regex(/^\d+$/).nullable().optional(),
    cover_attachment_id: z.string().uuid().nullable().optional(),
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
    const space = await getAuthorizedSpaceDetail({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
    return jsonSuccess({ space }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 65_536);
    const validated = updateSpaceSchema.safeParse(parsed);
    if (!validated.success) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Thông tin cập nhật space không hợp lệ.",
        status: 422,
      });
    }
    const d = validated.data;
    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc("rpc_update_space", {
      p_space_id: spaceId,
      p_expected_version: d.expected_version,
      p_name: d.name ?? null,
      p_description: d.description ?? null,
      p_clear_description: d.description === null,
      p_start_date: d.start_date ?? null,
      p_end_date: d.end_date ?? null,
      p_timezone: d.timezone ?? null,
      p_home_currency_code: d.home_currency_code?.toUpperCase() ?? null,
      p_trip_currency_codes: d.trip_currency_codes
        ? d.trip_currency_codes.map((c) => c.toUpperCase())
        : null,
      p_default_currency_code: d.default_currency_code?.toUpperCase() ?? null,
      p_budget_home_minor: d.budget_home_minor ?? null,
      p_clear_budget: d.budget_home_minor === null,
      p_cover_attachment_id: d.cover_attachment_id ?? null,
      p_clear_cover: d.cover_attachment_id === null,
    });
    if (error) throw new Error(error.message);
    scheduleSheetsSync();
    return jsonSuccess({ space: data }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      requireRecentReauth: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody<{ expected_version: number }>(
      request,
      4096
    );
    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc("rpc_soft_delete_space", {
      p_space_id: spaceId,
      p_expected_version: parsed.expected_version,
    });
    if (error) throw new Error(error.message);
    return jsonSuccess({ deleted: data }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export const maxDuration = 60;
