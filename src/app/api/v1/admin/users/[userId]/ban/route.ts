import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/server/admin/access";
import { setUserBan } from "@/server/admin/moderation";
import { requireConfirmationPin } from "@/server/auth/confirmation-pin";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";
const bodySchema = z
  .object({ banned: z.boolean(), reason: z.string().trim().min(3).max(200) })
  .strict();
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  const id = createRequestId();
  try {
    const s = await requireAdmin(request, { csrf: true });
    const { userId } = await context.params;
    if (!z.uuid().safeParse(userId).success)
      throw new AppError({
        code: "INVALID_USER",
        message: "Tài khoản không hợp lệ.",
        status: 422,
      });
    const { parsed } = await readBoundedJsonBody(request, 2048);
    const checked = bodySchema.safeParse(parsed);
    if (!checked.success)
      throw new AppError({
        code: "INVALID_INPUT",
        message: "Nhập lý do từ 3 đến 200 ký tự.",
        status: 422,
      });
    await requireConfirmationPin(s, request.headers.get("X-Voyara-PIN"));
    return jsonSuccess(
      await setUserBan(
        s.userId,
        userId,
        checked.data.banned,
        checked.data.reason,
      ),
      { requestId: id },
    );
  } catch (e) {
    return jsonError(e, id);
  }
}
