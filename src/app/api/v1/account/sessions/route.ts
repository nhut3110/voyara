import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { createRequestId, jsonError, jsonSuccess } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    const pool = getPrivatePgPool();
    const res = await pool.query(
      `SELECT
         session_hash,
         aal,
         user_agent_label,
         created_at,
         last_seen_at,
         idle_expires_at
       FROM private.web_sessions
       WHERE user_id = $1
         AND revoked_at IS NULL
         AND idle_expires_at > now()
         AND absolute_expires_at > now()
       ORDER BY last_seen_at DESC
       LIMIT 25`,
      [session.userId]
    );

    const sessions = res.rows.map((r) => ({
      id: (r.session_hash as string).slice(0, 12),
      is_current: r.session_hash === session.sessionHash,
      aal: r.aal as string,
      user_agent_label: (r.user_agent_label as string | null) ?? "Trình duyệt web",
      created_at: new Date(r.created_at as Date).toISOString(),
      last_seen_at: new Date(r.last_seen_at as Date).toISOString(),
    }));

    return jsonSuccess({ sessions }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
