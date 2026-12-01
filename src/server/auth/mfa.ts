import "server-only";
import crypto from "node:crypto";
import { Agent, fetch as undiciFetch } from "undici";
import { getServerEnv } from "@/server/env";
import { withPrivateTransaction, getPrivatePgPool } from "@/server/db/private-pg";
import { createPrivilegedSupabaseClient } from "@/server/db/supabase";
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  verifyRecoveryCode,
} from "@/server/security/crypto";
import {
  verifyAccessJwt,
  type AuthTokenPair,
} from "@/server/auth/identity";
import {
  createOrRotateWebSession,
  type AuthenticatedWebSession,
} from "@/server/auth/session";
import { AppError } from "@/server/http/api-response";

/** Read only the current authenticated user's verified TOTP factors. Never expose secrets. */
export async function getVerifiedTotpFactorId(session: AuthenticatedWebSession): Promise<string | null> {
  const env = getServerEnv();
  const response = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${session.accessToken}`, apikey: env.supabasePublishableKey },
    cache: "no-store",
  });
  if (!response.ok) throw new AppError({ code: "MFA_FACTORS_UNAVAILABLE", message: "Không thể tải phương thức xác thực. Vui lòng thử lại.", status: 503 });
  const user = await response.json() as { id: string; factors?: { id: string; factor_type: string; status: string }[] };
  if (user.id !== session.userId) throw new AppError({ code: "MFA_IDENTITY_MISMATCH", message: "Không thể xác minh tài khoản.", status: 403 });
  return user.factors?.find((factor) => factor.factor_type === "totp" && factor.status === "verified")?.id ?? null;
}

export async function enrollTotpFactor(
  session: AuthenticatedWebSession,
  friendlyName = "Voyara Authenticator"
) {
  const env = getServerEnv();
  const res = await fetch(`${env.supabaseUrl}/auth/v1/factors`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      apikey: env.supabasePublishableKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      factor_type: "totp",
      friendly_name: friendlyName.slice(0, 60),
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new AppError({
      code: "MFA_ENROLL_FAILED",
      message: "Không thể khởi tạo TOTP factor mới.",
      status: 422,
    });
  }

  const data = (await res.json()) as {
    id: string;
    totp?: { qr_code?: string; secret?: string; uri?: string };
  };

  return {
    factor_id: data.id,
    qr_code: data.totp?.qr_code ?? null,
    secret: data.totp?.secret ?? null,
    uri: data.totp?.uri ?? null,
  };
}

export async function challengeAndVerifyTotpFactor(params: {
  session: AuthenticatedWebSession;
  factorId: string;
  code: string;
  userAgent?: string | null;
}) {
  const env = getServerEnv();
  const cleanCode = params.code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new AppError({
      code: "MFA_INVALID_CODE",
      message: "Mã TOTP phải gồm đúng 6 chữ số.",
      status: 422,
    });
  }

  // Supabase binds a challenge to its source IP. Reuse one connection for the pair.
  const dispatcher = new Agent({ connections: 1, pipelining: 1 });
  const authFetch = (url: string, init: Parameters<typeof undiciFetch>[1]) => undiciFetch(url, { ...init, dispatcher, signal: AbortSignal.timeout(15_000) });
  let verifyJson: { access_token?: string; refresh_token?: string; expires_at?: number; expires_in?: number };
  try {
    const challengeRes = await authFetch(
      `${env.supabaseUrl}/auth/v1/factors/${encodeURIComponent(params.factorId)}/challenge`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.session.accessToken}`,
          apikey: env.supabasePublishableKey,
        },
        cache: "no-store",
      }
    );
    if (!challengeRes.ok) {
      await challengeRes.body?.cancel();
      throw new AppError({
        code: "MFA_CHALLENGE_FAILED",
        message: "Không thể tạo phiên thử thách TOTP.",
        status: 422,
      });
    }
    const challengeData = (await challengeRes.json()) as { id: string };

    const verifyRes = await authFetch(
      `${env.supabaseUrl}/auth/v1/factors/${encodeURIComponent(params.factorId)}/verify`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.session.accessToken}`,
          apikey: env.supabasePublishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          challenge_id: challengeData.id,
          code: cleanCode,
        }),
        cache: "no-store",
      }
    );

    if (!verifyRes.ok) {
      if (verifyRes.status === 429) {
        await verifyRes.body?.cancel();
        throw new AppError({ code: "MFA_RATE_LIMITED", message: "Bạn vừa thử mã xác thực. Vui lòng chờ vài giây rồi thử lại.", status: 429, retryAfterSeconds: Number(verifyRes.headers.get("Retry-After")) || 10 });
      }
      const upstream = await verifyRes.json().catch(() => ({})) as { error_code?: string };
      if (upstream.error_code === "mfa_ip_address_mismatch") {
        throw new AppError({ code: "MFA_NETWORK_CHANGED", message: "Kết nối xác thực vừa thay đổi. Vui lòng thử lại.", status: 503 });
      }
      throw new AppError({
        code: "MFA_INVALID_CODE",
        message: "Mã xác thực 6 chữ số không chính xác hoặc đã hết hạn.",
        status: 422,
      });
    }

    verifyJson = (await verifyRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      expires_in?: number;
    };
    if (!verifyJson.access_token || !verifyJson.refresh_token) {
      throw new AppError({
        code: "MFA_VERIFY_INVALID_RESPONSE",
        message: "Phản hồi nâng cấp phiên AAL2 không hợp lệ.",
        status: 502,
      });
    }

  } finally {
    await dispatcher.close();
  }

  const claims = await verifyAccessJwt(verifyJson.access_token);
  if (claims.sub !== params.session.userId || claims.aal !== "aal2") {
    throw new AppError({ code: "MFA_VERIFY_INVALID_RESPONSE", message: "Không xác minh được danh tính hoặc cấp bảo vệ AAL2.", status: 502 });
  }
  const newTokens: AuthTokenPair = {
    accessToken: verifyJson.access_token,
    refreshToken: verifyJson.refresh_token,
    expiresAt:
      typeof verifyJson.expires_at === "number"
        ? verifyJson.expires_at
        : Math.floor(Date.now() / 1000) + (verifyJson.expires_in ?? 3600),
  };

  let issuedRecoveryCodes: string[] | null = null;

  await withPrivateTransaction(async (client) => {
    const secRes = await client.query(
      `SELECT mfa_required, recovery_in_progress
       FROM private.account_security
       WHERE user_id = $1
       FOR UPDATE`,
      [params.session.userId]
    );
    const wasMfaRequired = Boolean(secRes.rows[0]?.mfa_required);
    const wasRecovery = Boolean(secRes.rows[0]?.recovery_in_progress);

    await client.query(
      `INSERT INTO private.account_security (
        user_id, mfa_required, recovery_in_progress, recovery_operation_id, factor_state_version, updated_at
      ) VALUES ($1, true, false, NULL, 1, now())
      ON CONFLICT (user_id) DO UPDATE
        SET mfa_required = true,
            recovery_in_progress = false,
            recovery_operation_id = NULL,
            factor_state_version = private.account_security.factor_state_version + 1,
            updated_at = now()`,
      [params.session.userId]
    );

    if (!wasMfaRequired || wasRecovery) {
      const codes = generateRecoveryCodes(10);
      const genId = crypto.randomUUID();
      await client.query(
        `DELETE FROM private.mfa_recovery_codes WHERE user_id = $1`,
        [params.session.userId]
      );
      for (const rawCode of codes) {
        const { codeHash, pepperVersion } = hashRecoveryCode(
          env.mfaRecoveryPepperRing,
          rawCode,
          params.session.userId
        );
        await client.query(
          `INSERT INTO private.mfa_recovery_codes (
            user_id, code_hash, pepper_version, generation_id
          ) VALUES ($1, $2, $3, $4)`,
          [params.session.userId, codeHash, pepperVersion, genId]
        );
      }
      issuedRecoveryCodes = codes;
    }
  });

  const rotated = await createOrRotateWebSession({
    userId: params.session.userId,
    authSessionId: claims.sessionId,
    aal: "aal2",
    tokens: newTokens,
    preserveReauthFromSessionHash: params.session.sessionHash,
    recoveryScoped: false,
    previousSessionHashToRevoke: params.session.sessionHash,
    userAgent: params.userAgent,
  });

  return {
    rotatedSession: rotated,
    recoveryCodes: issuedRecoveryCodes,
  };
}

export async function regenerateMfaRecoveryCodes(
  session: AuthenticatedWebSession
): Promise<string[]> {
  if (!session.mfaRequired || session.aal !== "aal2") {
    throw new AppError({
      code: "MFA_CHALLENGE_REQUIRED",
      message: "Cần xác thực TOTP để tạo bộ mã khôi phục mới.",
      status: 403,
    });
  }
  const env = getServerEnv();
  const codes = generateRecoveryCodes(10);
  const genId = crypto.randomUUID();

  await withPrivateTransaction(async (client) => {
    await client.query(
      `DELETE FROM private.mfa_recovery_codes WHERE user_id = $1`,
      [session.userId]
    );
    for (const rawCode of codes) {
      const { codeHash, pepperVersion } = hashRecoveryCode(
        env.mfaRecoveryPepperRing,
        rawCode,
        session.userId
      );
      await client.query(
        `INSERT INTO private.mfa_recovery_codes (
          user_id, code_hash, pepper_version, generation_id
        ) VALUES ($1, $2, $3, $4)`,
        [session.userId, codeHash, pepperVersion, genId]
      );
    }
  });

  return codes;
}

export async function unenrollTotpFactor(params: {
  session: AuthenticatedWebSession;
  factorId: string;
}): Promise<void> {
  if (params.session.aal !== "aal2") {
    throw new AppError({
      code: "MFA_CHALLENGE_REQUIRED",
      message: "Cần xác thực TOTP trước khi tắt MFA.",
      status: 403,
    });
  }
  const env = getServerEnv();
  const res = await fetch(
    `${env.supabaseUrl}/auth/v1/factors/${encodeURIComponent(params.factorId)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${params.session.accessToken}`,
        apikey: env.supabasePublishableKey,
      },
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new AppError({
      code: "MFA_UNENROLL_FAILED",
      message: "Không thể gỡ TOTP factor.",
      status: 422,
    });
  }

  const remainingFactorId = await getVerifiedTotpFactorId(params.session);
  await withPrivateTransaction(async (client) => {
    await client.query(
      `UPDATE private.account_security
         SET mfa_required = $2,
             recovery_in_progress = false,
             factor_state_version = factor_state_version + 1,
             updated_at = now()
       WHERE user_id = $1`,
      [params.session.userId, Boolean(remainingFactorId)]
    );
    if (!remainingFactorId) await client.query(
      `DELETE FROM private.mfa_recovery_codes WHERE user_id = $1`,
      [params.session.userId]
    );
  });
}

export async function consumeRecoveryCodeAndEnterRecoveryMode(params: {
  session: AuthenticatedWebSession;
  recoveryCode: string;
  ipKey: string;
}): Promise<void> {

  const env = getServerEnv();
  const pool = getPrivatePgPool();

  // Rate limit: max 5 attempts/day per user and per IP
  for (const key of [
    `mfa_recover:user:${params.session.userId}`,
    `mfa_recover:ip:${params.ipKey}`,
  ]) {
    const rl = await pool.query(
      `SELECT * FROM private.consume_rate_limit($1, 5, 86400)`,
      [key]
    );
    if (!rl.rows[0]?.allowed) {
      throw new AppError({
        code: "RATE_LIMITED",
        message: "Đã vượt giới hạn 5 lần thử mã khôi phục trong 24 giờ.",
        status: 429,
        retryAfterSeconds: rl.rows[0]?.retry_after_seconds ?? 3600,
      });
    }
  }

  await withPrivateTransaction(async (client) => {
    await client.query(
      `SELECT * FROM private.account_security WHERE user_id = $1 FOR UPDATE`,
      [params.session.userId]
    );
    const codeRows = await client.query(
      `SELECT id, code_hash, pepper_version
       FROM private.mfa_recovery_codes
       WHERE user_id = $1 AND consumed_at IS NULL
       FOR UPDATE`,
      [params.session.userId]
    );

    let matchedId: string | null = null;
    for (const r of codeRows.rows) {
      if (
        verifyRecoveryCode(
          env.mfaRecoveryPepperRing,
          params.recoveryCode,
          params.session.userId,
          r.code_hash as string,
          r.pepper_version as string
        )
      ) {
        matchedId = r.id as string;
        break;
      }
    }

    if (!matchedId) {
      throw new AppError({
        code: "MFA_RECOVERY_CODE_INVALID",
        message: "Mã khôi phục không hợp lệ hoặc đã được sử dụng.",
        status: 422,
      });
    }

    await client.query(
      `UPDATE private.mfa_recovery_codes SET consumed_at = now() WHERE id = $1`,
      [matchedId]
    );
    await client.query(
      `UPDATE private.account_security
         SET recovery_in_progress = true,
             recovery_operation_id = gen_random_uuid(),
             tokens_revoked_before = now(),
             updated_at = now()
       WHERE user_id = $1`,
      [params.session.userId]
    );
    await client.query(
      `UPDATE private.web_sessions
         SET revoked_at = now()
       WHERE user_id = $1 AND session_hash <> $2 AND revoked_at IS NULL`,
      [params.session.userId, params.session.sessionHash]
    );
    await client.query(
      `UPDATE private.web_sessions
         SET recovery_scoped = true
       WHERE session_hash = $1`,
      [params.session.sessionHash]
    );
  });

  // Remove old Auth factors via narrow privileged Auth admin path; fail closed if removal fails
  const admin = createPrivilegedSupabaseClient();
  const { data: factorsData, error: listErr } =
    await admin.auth.admin.mfa.listFactors({ userId: params.session.userId });
  if (listErr) {
    throw new AppError({
      code: "MFA_RECOVERY_FACTOR_RESET_PENDING",
      message: "Tài khoản đã khóa an toàn để khôi phục nhưng chưa xóa được factor cũ. Vui lòng thử lại.",
      status: 503,
    });
  }
  for (const factor of factorsData.factors ?? []) {
    const { error: delErr } = await admin.auth.admin.mfa.deleteFactor({
      userId: params.session.userId,
      id: factor.id,
    });
    if (delErr) {
      throw new AppError({
        code: "MFA_RECOVERY_FACTOR_RESET_PENDING",
        message: "Không thể xóa factor cũ hoàn chỉnh. Quyền truy cập vẫn được khóa an toàn.",
        status: 503,
      });
    }
  }
}
