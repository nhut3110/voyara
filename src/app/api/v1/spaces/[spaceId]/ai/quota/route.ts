import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { AppError, jsonError, jsonSuccess, readBoundedJsonBody } from "@/server/http/api-response";

const schema = z.object({ enabled: z.boolean(), daily_turn_limit: z.number().int().min(1).max(100), daily_tokens: z.number().int().min(4000).max(5000000) });
export async function PUT(request: NextRequest, context: { params: Promise<{ spaceId: string }> }) {
  try {
    const session = await requireAuthenticatedSession(request, { requireCsrf: true });
    const { spaceId } = await context.params;
    const space = await getAuthorizedSpaceDetail({ accessToken: session.accessToken, userId: session.userId, spaceId });
    if (space.role !== "owner") throw new AppError({ code: "FORBIDDEN", message: "Chỉ chủ sở hữu mới thay đổi hạn mức AI.", status: 403 });
    if (space.status !== "active") throw new AppError({ code: "SPACE_ARCHIVED_READ_ONLY", message: "Chuyến đi đã lưu trữ.", status: 409 });
    const { parsed } = await readBoundedJsonBody(request, 2048);
    const body = schema.parse(parsed);
    await getPrivatePgPool().query(`INSERT INTO public.space_ai_settings (space_id, quota_enabled, daily_turn_limit, quota_daily_tokens) VALUES ($1,$2,$3,$4)
      ON CONFLICT (space_id) DO UPDATE SET quota_enabled=$2, daily_turn_limit=$3, quota_daily_tokens=$4, version=public.space_ai_settings.version+1, updated_at=now()`, [spaceId, body.enabled, body.daily_turn_limit, body.daily_tokens]);
    return jsonSuccess(body);
  } catch (error) { return jsonError(error); }
}
