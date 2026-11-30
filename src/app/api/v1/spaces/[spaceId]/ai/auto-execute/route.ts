import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { AppError, jsonError, jsonSuccess, readBoundedJsonBody } from "@/server/http/api-response";

export async function PUT(request: NextRequest, context: { params: Promise<{ spaceId: string }> }) {
  try {
    const session = await requireAuthenticatedSession(request, { requireCsrf: true });
    const { spaceId } = await context.params;
    const space = await getAuthorizedSpaceDetail({ accessToken: session.accessToken, userId: session.userId, spaceId });
    if (space.role !== "owner") throw new AppError({ code: "FORBIDDEN", message: "Chỉ chủ sở hữu mới có thể thay đổi chế độ này.", status: 403 });
    const { parsed } = await readBoundedJsonBody(request, 1024);
    const { enabled } = z.object({ enabled: z.boolean() }).parse(parsed);
    await getPrivatePgPool().query(`INSERT INTO public.space_ai_settings (space_id, auto_execute) VALUES ($1, $2)
      ON CONFLICT (space_id) DO UPDATE SET auto_execute = $2, version = public.space_ai_settings.version + 1, updated_at = now()`, [spaceId, enabled]);
    return jsonSuccess({ enabled });
  } catch (err) { return jsonError(err); }
}
