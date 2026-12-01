import "server-only";
import type { AuthenticatedWebSession } from "@/server/auth/session";
import { getPrivatePgPool, withPrivateTransaction } from "@/server/db/private-pg";
import { getServerEnv } from "@/server/env";
import { AppError } from "@/server/http/api-response";
import { hashConfirmationPin, isConfirmationPin, verifyConfirmationPin } from "@/server/security/pin-crypto";

export async function getConfirmationPinStatus(userId: string) {
  const result = await getPrivatePgPool().query("SELECT locked_until FROM private.account_confirmation_pins WHERE user_id = $1", [userId]);
  return { configured: result.rowCount === 1, locked_until: result.rows[0]?.locked_until ?? null };
}

export async function setConfirmationPin(session: AuthenticatedWebSession, pin: unknown) {
  if (!isConfirmationPin(pin)) throw new AppError({ code: "PIN_INVALID_FORMAT", message: "Mã PIN phải gồm đúng 6 chữ số.", status: 422 });
  const ring = getServerEnv().mfaRecoveryPepperRing;
  await withPrivateTransaction(async (client) => {
    // Serializes first setup and concurrent reset, including when no PIN row exists yet.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 1729))", [session.userId]);
    const existing = await client.query("SELECT user_id FROM private.account_confirmation_pins WHERE user_id = $1 FOR UPDATE", [session.userId]);
    if (existing.rowCount) {
      // Check and consume the actual session's proof under lock, never a client-supplied timestamp.
      const proof = await client.query(`UPDATE private.web_sessions SET reauth_verified_at = NULL
        WHERE session_hash = $1 AND user_id = $2 AND revoked_at IS NULL
        AND reauth_verified_at > now() - interval '5 minutes' RETURNING session_hash`, [session.sessionHash, session.userId]);
      if (!proof.rowCount) throw new AppError({ code: "REAUTH_REQUIRED", message: "Xác thực lại Google để đổi hoặc đặt lại mã PIN.", status: 403 });
    }
    const value = await hashConfirmationPin(pin, session.userId, ring);
    await client.query(`INSERT INTO private.account_confirmation_pins (user_id, pin_hash, salt, pepper_version)
      VALUES ($1, $2, $3, $4) ON CONFLICT (user_id) DO UPDATE SET pin_hash = excluded.pin_hash,
      salt = excluded.salt, pepper_version = excluded.pepper_version, failed_attempts = 0, locked_until = NULL, updated_at = now()`,
      [session.userId, value.hash, value.salt, value.version]);
    // A Google-verified reset restores access; a PIN alone cannot reset this budget.
    await client.query("DELETE FROM private.rate_limits WHERE bucket_key = $1", [`confirmation_pin:${session.userId}`]);
  });
}

/** Verification belongs to this mutation request only. No reusable unlock token/window. */
export async function requireConfirmationPin(session: AuthenticatedWebSession, pin: string | null) {
  const result = await withPrivateTransaction(async (client) => {
    const selected = await client.query(`SELECT pin_hash, salt, pepper_version, failed_attempts, locked_until,
      locked_until > now() AS locked FROM private.account_confirmation_pins WHERE user_id = $1 FOR UPDATE`, [session.userId]);
    const row = selected.rows[0];
    if (!row) return "setup";
    if (row.locked) return "locked";
    if (pin === null) return "required";
    if (!isConfirmationPin(pin)) return "invalid";
    const limit = await client.query("SELECT * FROM private.consume_rate_limit($1, 20, 86400)", [`confirmation_pin:${session.userId}`]);
    if (!limit.rows[0]?.allowed) return "daily_limit";
    if (!await verifyConfirmationPin(pin, session.userId, getServerEnv().mfaRecoveryPepperRing, row)) {
      await client.query(`UPDATE private.account_confirmation_pins SET failed_attempts = failed_attempts + 1,
        locked_until = CASE WHEN (failed_attempts + 1) % 5 = 0 THEN now() + interval '15 minutes' ELSE NULL END
        WHERE user_id = $1`, [session.userId]);
      return (Number(row.failed_attempts) + 1) % 5 === 0 ? "locked" : "invalid";
    }
    // Correct confirmations do not exhaust the daily failed-guess budget.
    await client.query("UPDATE private.rate_limits SET hit_count = greatest(hit_count - 1, 0) WHERE bucket_key = $1", [`confirmation_pin:${session.userId}`]);
    await client.query("UPDATE private.account_confirmation_pins SET failed_attempts = 0, locked_until = NULL WHERE user_id = $1", [session.userId]);
    return "ok";
  });
  // Throw after COMMIT so failed attempts and limits survive failed requests.
  if (result === "ok") return;
  const errors = {
    setup: ["PIN_SETUP_REQUIRED", "Thiết lập mã PIN trong Tài khoản & bảo mật trước khi xác nhận.", 403],
    required: ["PIN_REQUIRED", "Nhập mã PIN 6 số để xác nhận.", 403],
    invalid: ["PIN_INVALID", "Mã PIN chưa đúng. Vui lòng thử lại.", 403],
    locked: ["PIN_LOCKED", "Đã nhập sai 5 lần. Vui lòng thử lại sau 15 phút hoặc đặt lại PIN qua Google.", 429],
    daily_limit: ["PIN_RATE_LIMITED", "Đã nhập sai quá nhiều lần hôm nay. Vui lòng thử lại sau hoặc đặt lại PIN qua Google.", 429],
  } as const;
  const [code, message, status] = errors[result];
  throw new AppError({ code, message, status });
}

/** AI deletion follows the same PIN boundary as deleting an expense manually. */
export async function requirePinForAiDrafts(session: AuthenticatedWebSession, pin: string | null, spaceId: string, draftIds: string[]) {
  const drafts = await getPrivatePgPool().query(`SELECT 1 FROM private.ai_drafts
    WHERE id = ANY($1::uuid[]) AND space_id = $2 AND actor_user_id = $3 AND draft_kind = 'delete' LIMIT 1`, [draftIds, spaceId, session.userId]);
  if (drafts.rowCount) await requireConfirmationPin(session, pin);
}
