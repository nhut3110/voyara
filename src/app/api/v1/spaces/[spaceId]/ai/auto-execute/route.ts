import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { withPrivateTransaction } from "@/server/db/private-pg";
import { AppError, jsonError, jsonSuccess, readBoundedJsonBody } from "@/server/http/api-response";

export async function PUT(request: NextRequest, context: { params: Promise<{ spaceId: string }> }) {
  try {
    const session = await requireAuthenticatedSession(request, { requireCsrf: true });
    const { spaceId } = await context.params;
    const space = await getAuthorizedSpaceDetail({ accessToken: session.accessToken, userId: session.userId, spaceId });
    if (space.role !== "owner") throw new AppError({ code: "FORBIDDEN", message: "Chỉ chủ sở hữu mới có thể thay đổi chế độ này.", status: 403 });
    const { parsed } = await readBoundedJsonBody(request, 1024);
    const { enabled, expected_version } = z.object({ enabled: z.boolean(), expected_version: z.number().int().positive().optional() }).parse(parsed);
    await withPrivateTransaction(async (client) => {
      const owner = await client.query("SELECT owner_id,status FROM public.spaces WHERE id=$1 AND deleted_at IS NULL FOR UPDATE", [spaceId]);
      if (owner.rows[0]?.owner_id !== session.userId || owner.rows[0]?.status !== "active") throw new AppError({ code: "FORBIDDEN", message: "Chỉ chủ sở hữu chuyến đi đang hoạt động mới được thay đổi chế độ này.", status: 403 });
      const current = await client.query("SELECT version FROM public.space_ai_settings WHERE space_id=$1 FOR UPDATE", [spaceId]);
      if (expected_version !== undefined && Number(current.rows[0]?.version ?? 1) !== expected_version) throw new AppError({ code: "VERSION_CONFLICT", message: "Cài đặt vừa đổi. Tải lại và thử lại.", status: 409 });
      await client.query(`INSERT INTO public.space_ai_settings (space_id, auto_execute) VALUES ($1, $2)
        ON CONFLICT (space_id) DO UPDATE SET auto_execute = $2, version = public.space_ai_settings.version + 1, updated_at = now()`, [spaceId, enabled]);
    });
    return jsonSuccess({ enabled });
  } catch (err) { return jsonError(err); }
}
