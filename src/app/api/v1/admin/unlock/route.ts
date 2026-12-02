import { type NextRequest } from "next/server";
import { requireAdmin, auditAdmin } from "@/server/admin/access";
import { requireConfirmationPin } from "@/server/auth/confirmation-pin";
import { getPrivatePgPool } from "@/server/db/private-pg";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";
export async function POST(request: NextRequest) {
  const id = createRequestId();
  try {
    const session = await requireAdmin(request, { csrf: true, locked: true });
    const { parsed } = await readBoundedJsonBody<{ pin?: unknown }>(
      request,
      1024,
    );
    const before = await getPrivatePgPool().query(
      "SELECT updated_at::text AS updated_at FROM private.account_confirmation_pins WHERE user_id=$1",
      [session.userId],
    );
    try {
      await requireConfirmationPin(
        session,
        typeof parsed?.pin === "string" ? parsed.pin : null,
      );
    } catch (error) {
      await auditAdmin(session.userId, "unlock", "denied");
      throw error;
    }
    const grant = await getPrivatePgPool().query(
      `UPDATE private.web_sessions ws SET admin_unlocked_until=now()+interval '10 minutes',
      admin_pin_version=p.updated_at FROM private.account_confirmation_pins p
      WHERE ws.session_hash=$1 AND ws.user_id=$2 AND p.user_id=ws.user_id AND ws.revoked_at IS NULL AND p.updated_at=$3 RETURNING ws.session_hash`,
      [session.sessionHash, session.userId, before.rows[0]?.updated_at],
    );
    if (!grant.rowCount)
      throw new AppError({
        code: "ADMIN_PIN_REQUIRED",
        message: "PIN hoặc phiên vừa thay đổi. Hãy xác nhận lại.",
        status: 403,
      });
    await auditAdmin(session.userId, "unlock", "success");
    return jsonSuccess({ unlocked: true, expires_in: 600 }, { requestId: id });
  } catch (error) {
    return jsonError(error, id);
  }
}
