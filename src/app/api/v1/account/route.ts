import type { NextRequest } from "next/server";
import {
  clearSessionCookies,
  isRequestSecure,
  requireAuthenticatedSession,
  revokeAllUserWebSessions,
} from "@/server/auth/session";
import { listSpacesForUser } from "@/server/spaces/service";
import { createPrivilegedSupabaseClient } from "@/server/db/supabase";
import { getPrivatePgPool } from "@/server/db/private-pg";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      requireRecentReauth: true,
    });

    const { parsed } = await readBoundedJsonBody<{ confirm?: string }>(
      request,
      4096
    );
    if (parsed?.confirm !== "DELETE_MY_ACCOUNT") {
      throw new AppError({
        code: "CONFIRMATION_REQUIRED",
        message: "Vui lòng xác nhận xóa tài khoản bằng mã DELETE_MY_ACCOUNT.",
        status: 422,
      });
    }

    const spaces = await listSpacesForUser({
      accessToken: session.accessToken,
      userId: session.userId,
    });

    if (spaces.ownedCount > 0) {
      throw new AppError({
        code: "OWNED_SPACES_REMAIN",
        message:
          "Bạn vẫn đang sở hữu space chưa xóa. Hãy chuyển quyền sở hữu hoặc xóa mềm toàn bộ space sở hữu trước khi xóa tài khoản.",
        status: 409,
      });
    }

    // Pseudonymize profile display name and remove active partner memberships before deleting Auth user
    const pool = getPrivatePgPool();
    await pool.query(
      `UPDATE public.space_members SET removed_at = now() WHERE user_id = $1 AND removed_at IS NULL`,
      [session.userId]
    );
    await pool.query(
      `UPDATE public.profiles SET display_name = 'Tài khoản đã xóa', updated_at = now() WHERE user_id = $1`,
      [session.userId]
    );

    await revokeAllUserWebSessions(session);
    const admin = createPrivilegedSupabaseClient();
    // Preserve ledger foreign keys while Auth obfuscates the deleted identity.
    const { error: deleteError } = await admin.auth.admin.deleteUser(session.userId, true);
    if (deleteError) throw new AppError({ code: "ACCOUNT_DELETE_FAILED", message: "Chưa hoàn tất xóa tài khoản. Vui lòng thử lại.", status: 503 });

    const res = jsonSuccess({ deleted: true }, { requestId });
    clearSessionCookies(res, isRequestSecure(new URL(request.url).origin));
    return res;
  } catch (err) {
    return jsonError(err, requestId);
  }
}
