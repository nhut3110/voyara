import "server-only";
import type { NextRequest } from "next/server";
import {
  requireAuthenticatedSession,
  type AuthenticatedWebSession,
} from "@/server/auth/session";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { AppError } from "@/server/http/api-response";
import { matchesSuperAdmin } from "./identity";

export async function auditAdmin(
  actorId: string,
  action: string,
  outcome: "success" | "denied",
  targetId?: string,
) {
  await getPrivatePgPool().query(
    `INSERT INTO private.admin_audit_events(actor_id,target_id,action,outcome)
    VALUES($1,$2,$3,$4)`,
    [actorId, targetId ?? null, action, outcome],
  );
}
export async function requireSuperAdminIdentity(
  session: AuthenticatedWebSession,
) {
  const result = await getPrivatePgPool().query(
    `SELECT u.id, lower(u.email) AS email, i.provider_id,
    (u.email_confirmed_at IS NOT NULL AND i.identity_data->>'email_verified' = 'true') AS verified
    FROM auth.users u JOIN auth.identities i ON i.user_id=u.id AND i.provider='google'
    WHERE u.id=$1 AND u.deleted_at IS NULL`,
    [session.userId],
  );
  if (!result.rows.some(matchesSuperAdmin)) {
    // Bounded to one denied-access event per account per hour; no URL or request payload.
    await getPrivatePgPool().query(
      `INSERT INTO private.admin_audit_events(actor_id,action,outcome)
      SELECT $1,'access','denied' FROM private.consume_rate_limit($2,1,3600) WHERE allowed`,
      [session.userId, `admin_denied:${session.userId}`],
    );
    throw new AppError({
      code: "NOT_FOUND",
      message: "Không tìm thấy trang.",
      status: 404,
    });
  }
}
export async function isAdminUnlocked(session: AuthenticatedWebSession) {
  const result = await getPrivatePgPool().query(
    `SELECT 1 FROM private.web_sessions ws
    JOIN private.account_confirmation_pins p ON p.user_id=ws.user_id
    WHERE ws.session_hash=$1 AND ws.user_id=$2 AND ws.revoked_at IS NULL
    AND ws.admin_unlocked_until>now() AND ws.admin_pin_version=p.updated_at AND (p.locked_until IS NULL OR p.locked_until<=now())`,
    [session.sessionHash, session.userId],
  );
  return result.rowCount === 1;
}
export async function requireAdmin(
  request: NextRequest,
  options?: { csrf?: boolean; locked?: boolean },
) {
  const session = await requireAuthenticatedSession(request, {
    requireCsrf: options?.csrf,
  });
  await requireSuperAdminIdentity(session);
  if (!options?.locked && !(await isAdminUnlocked(session))) {
    throw new AppError({
      code: "ADMIN_PIN_REQUIRED",
      message: "Nhập PIN để mở dashboard quản trị.",
      status: 403,
    });
  }
  return session;
}
