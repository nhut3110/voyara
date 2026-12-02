import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { aiQuotaSchema, saveAiQuota } from "@/server/ai/quota-settings";
import { AppError, jsonError, jsonSuccess, readBoundedJsonBody } from "@/server/http/api-response";
export async function PUT(request: NextRequest, context: { params: Promise<{ spaceId: string }> }) {
  try {
    const session = await requireAuthenticatedSession(request, { requireCsrf: true });
    const { spaceId } = await context.params;
    const space = await getAuthorizedSpaceDetail({ accessToken: session.accessToken, userId: session.userId, spaceId });
    if (space.role !== "owner") throw new AppError({ code: "FORBIDDEN", message: "Chỉ chủ sở hữu mới thay đổi hạn mức AI.", status: 403 });
    const { parsed } = await readBoundedJsonBody(request, 2048);
    const input = aiQuotaSchema.safeParse(parsed);
    if (!input.success) throw new AppError({ code: "VALIDATION_ERROR", message: "Nhập giới hạn là số nguyên dương, hoặc tắt giới hạn. Cần chọn ít nhất một mục khi bật.", status: 422 });
    return jsonSuccess(await saveAiQuota(session.userId, spaceId, input.data));
  } catch (error) { return jsonError(error); }
}
