import "server-only";
import { withPrivateTransaction } from "@/server/db/private-pg";
import { AppError } from "@/server/http/api-response";
import { SUPER_ADMIN } from "./identity";
export async function setUserBan(
  actorId: string,
  userId: string,
  banned: boolean,
  reason: string,
) {
  if (actorId !== SUPER_ADMIN.userId || userId === SUPER_ADMIN.userId)
    throw new AppError({
      code: "FORBIDDEN",
      message: "Không thể thực hiện thao tác này.",
      status: 403,
    });
  return withPrivateTransaction(async (c) => {
    const user = await c.query(
      "SELECT id FROM auth.users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE",
      [userId],
    );
    if (!user.rowCount)
      throw new AppError({
        code: "NOT_FOUND",
        message: "Không tìm thấy tài khoản.",
        status: 404,
      });
    if (banned) {
      await c.query(
        `INSERT INTO private.admin_user_bans(user_id,reason) VALUES($1,$2)
        ON CONFLICT(user_id) DO UPDATE SET reason=excluded.reason,banned_at=now()`,
        [userId, reason],
      );
      await c.query(
        `INSERT INTO private.revoked_auth_sessions(auth_session_id,user_id,reason)
        SELECT id,user_id,'admin_ban' FROM auth.sessions WHERE user_id=$1 ON CONFLICT DO NOTHING`,
        [userId],
      );
      await c.query(
        "UPDATE private.web_sessions SET revoked_at=now(),admin_unlocked_until=NULL WHERE user_id=$1 AND revoked_at IS NULL",
        [userId],
      );
      await c.query(
        `INSERT INTO private.account_security(user_id,tokens_revoked_before) VALUES($1,now())
        ON CONFLICT(user_id) DO UPDATE SET tokens_revoked_before=now(),updated_at=now()`,
        [userId],
      );
      // Supabase Auth itself blocks new sign-ins/refreshes. App/RLS ban remains authoritative.
      await c.query(
        "UPDATE auth.users SET banned_until='9999-12-31'::timestamptz WHERE id=$1",
        [userId],
      );
    } else {
      await c.query("DELETE FROM private.admin_user_bans WHERE user_id=$1", [
        userId,
      ]);
      await c.query("UPDATE auth.users SET banned_until=NULL WHERE id=$1", [
        userId,
      ]);
    }
    await c.query(
      `INSERT INTO private.admin_audit_events(actor_id,target_id,action,outcome) VALUES($1,$2,$3,'success')`,
      [actorId, userId, banned ? "user_ban" : "user_unban"],
    );
    return { banned };
  });
}
