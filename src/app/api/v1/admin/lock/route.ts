import { type NextRequest } from "next/server";
import { requireAdmin, auditAdmin } from "@/server/admin/access";
import { getPrivatePgPool } from "@/server/db/private-pg";
import {
  createRequestId,
  jsonError,
  jsonSuccess,
} from "@/server/http/api-response";
export async function POST(request: NextRequest) {
  const id = createRequestId();
  try {
    const s = await requireAdmin(request, { csrf: true, locked: true });
    await getPrivatePgPool().query(
      "UPDATE private.web_sessions SET admin_unlocked_until=NULL,admin_pin_version=NULL WHERE session_hash=$1",
      [s.sessionHash],
    );
    await auditAdmin(s.userId, "lock", "success");
    return jsonSuccess({ locked: true }, { requestId: id });
  } catch (e) {
    return jsonError(e, id);
  }
}
