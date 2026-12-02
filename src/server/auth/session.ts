import { requiresConfirmationPin } from "@/server/security/confirmation-policy";
import "server-only";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/server/env";
import { getPrivatePgPool, withPrivateTransaction } from "@/server/db/private-pg";
import {
  decryptWithKeyRing,
  encryptWithKeyRing,
  generateRandomBase64UrlToken,
  sha256Hex,
} from "@/server/security/crypto";
import {
  verifyAccessJwt,
  type AuthTokenPair,
} from "@/server/auth/identity";
import { AppError, verifyCsrfHeader } from "@/server/http/api-response";

const SESSION_IDLE_SECONDS = 7 * 24 * 3600; // 7 days
const SESSION_ABSOLUTE_SECONDS = 30 * 24 * 3600; // 30 days
const RECENT_REAUTH_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

export interface AuthenticatedWebSession {
  sessionHash: string;
  userId: string;
  authSessionId: string | null;
  accessToken: string;
  csrfToken: string;
  csrfHash: string;
  aal: "aal1" | "aal2";
  mfaRequired: boolean;
  recoveryInProgress: boolean;
  recoveryScoped: boolean;
  reauthVerifiedAt: Date | null;
  isRecentReauth: boolean;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
}

export function getCookieNames(isSecureOrigin: boolean) {
  return {
    session: isSecureOrigin ? "__Host-voyara_session" : "voyara_session",
    csrfReadable: isSecureOrigin ? "__Host-voyara_csrf" : "voyara_csrf",
    preAuthCsrf: isSecureOrigin ? "__Host-voyara_pre_csrf" : "voyara_pre_csrf",
    oauthNonce: isSecureOrigin ? "__Host-voyara_oauth" : "voyara_oauth",
    inviteContext: isSecureOrigin ? "__Host-voyara_invite" : "voyara_invite",
  };
}

export function isRequestSecure(requestOrigin?: string): boolean {
  const env = getServerEnv();
  if (requestOrigin) {
    return requestOrigin.startsWith("https://");
  }
  return env.appOrigin.startsWith("https://");
}

function deriveCsrfTokenFromSessionSecret(rawSessionSecret: string): {
  csrfToken: string;
  csrfHash: string;
} {
  const csrfToken = sha256Hex(`csrf:${rawSessionSecret}`);
  const csrfHash = sha256Hex(csrfToken);
  return { csrfToken, csrfHash };
}

export async function createOrRotateWebSession(params: {
  userId: string;
  authSessionId: string | null;
  aal: "aal1" | "aal2";
  tokens: AuthTokenPair;
  markReauthVerified?: boolean;
  preserveReauthFromSessionHash?: string | null;
  recoveryScoped?: boolean;
  previousSessionHashToRevoke?: string | null;
  userAgent?: string | null;
}): Promise<{
  rawSessionSecret: string;
  csrfToken: string;
  maxAgeSeconds: number;
}> {
  const env = getServerEnv();
  const rawSessionSecret = generateRandomBase64UrlToken(32); // 256 bits
  const sessionHash = sha256Hex(rawSessionSecret);
  const { csrfToken, csrfHash } = deriveCsrfTokenFromSessionSecret(rawSessionSecret);

  const sealedTokens = encryptWithKeyRing(
    env.sessionKeyRing,
    JSON.stringify(params.tokens),
    `web_session:${params.userId}:${sessionHash}`
  );

  await withPrivateTransaction(async (client) => {
    if (params.previousSessionHashToRevoke) {
      await client.query(
        `UPDATE private.web_sessions
           SET revoked_at = now()
         WHERE session_hash = $1 AND revoked_at IS NULL`,
        [params.previousSessionHashToRevoke]
      );
    }

    await client.query(
      `INSERT INTO private.web_sessions (
        session_hash,
        user_id,
        auth_session_id,
        ciphertext_tokens,
        encryption_key_version,
        csrf_hash,
        auth_time,
        reauth_verified_at,
        aal,
        recovery_scoped,
        idle_expires_at,
        absolute_expires_at,
        user_agent_label
      ) VALUES (
        $1, $2, $3, $4, $5, $6, now(),
        CASE WHEN $7::boolean THEN now() ELSE (SELECT reauth_verified_at FROM private.web_sessions WHERE session_hash = $13 AND user_id = $2) END,
        $8,
        $9,
        now() + ($10 || ' seconds')::interval,
        now() + ($11 || ' seconds')::interval,
        $12
      )`,
      [
        sessionHash,
        params.userId,
        params.authSessionId,
        sealedTokens.ciphertext,
        sealedTokens.keyVersion,
        csrfHash,
        Boolean(params.markReauthVerified),
        params.aal,
        Boolean(params.recoveryScoped),
        SESSION_IDLE_SECONDS,
        SESSION_ABSOLUTE_SECONDS,
        params.userAgent ? params.userAgent.slice(0, 180) : null,
        params.preserveReauthFromSessionHash ?? null,
      ]
    );
  });

  return {
    rawSessionSecret,
    csrfToken,
    maxAgeSeconds: SESSION_IDLE_SECONDS,
  };
}

export function attachSessionCookies(
  response: NextResponse,
  params: {
    rawSessionSecret: string;
    csrfToken: string;
    maxAgeSeconds: number;
    secure: boolean;
  }
): void {
  const names = getCookieNames(params.secure);
  response.cookies.set(names.session, params.rawSessionSecret, {
    httpOnly: true,
    secure: params.secure,
    sameSite: "lax",
    path: "/",
    maxAge: params.maxAgeSeconds,
  });
  response.cookies.set(names.csrfReadable, params.csrfToken, {
    httpOnly: false,
    secure: params.secure,
    sameSite: "lax",
    path: "/",
    maxAge: params.maxAgeSeconds,
  });
}

export function clearSessionCookies(
  response: NextResponse,
  secure: boolean
): void {
  const names = getCookieNames(secure);
  for (const name of [
    names.session,
    names.csrfReadable,
    names.oauthNonce,
  ]) {
    response.cookies.set(name, "", {
      httpOnly: name !== names.csrfReadable,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
}

async function refreshTokensSerialized(
  sessionHash: string,
  userId: string
): Promise<AuthTokenPair | null> {
  const env = getServerEnv();
  const leaseOwner = generateRandomBase64UrlToken(12);

  const client = await getPrivatePgPool().connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(
      `SELECT ciphertext_tokens, encryption_key_version, revoked_at
       FROM private.web_sessions
       WHERE session_hash = $1 AND user_id = $2
       FOR UPDATE`,
      [sessionHash, userId]
    );

    if (res.rowCount !== 1 || res.rows[0].revoked_at) {
      await client.query("ROLLBACK");
      return null;
    }

    const currentTokens = JSON.parse(
      decryptWithKeyRing(
        env.sessionKeyRing,
        res.rows[0].ciphertext_tokens as string,
        res.rows[0].encryption_key_version as string,
        `web_session:${userId}:${sessionHash}`
      )
    ) as AuthTokenPair;

    // If another concurrent tab already refreshed while we waited for the row lock, reuse it!
    if (currentTokens.expiresAt > Math.floor(Date.now() / 1000) + 45) {
      await client.query("COMMIT");
      return currentTokens;
    }

    await client.query(
      `UPDATE private.web_sessions
         SET refresh_lease_owner = $2,
             refresh_lease_until = now() + interval '15 seconds'
       WHERE session_hash = $1`,
      [sessionHash, leaseOwner]
    );

    const refreshRes = await fetch(
      `${env.supabaseUrl}/auth/v1/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: env.supabasePublishableKey,
        },
        body: JSON.stringify({
          refresh_token: currentTokens.refreshToken,
        }),
        redirect: "manual",
        cache: "no-store",
      }
    );

    if (!refreshRes.ok) {
      await client.query(
        `UPDATE private.web_sessions SET revoked_at = now() WHERE session_hash = $1`,
        [sessionHash]
      );
      await client.query("COMMIT");
      return null;
    }

    const tokenJson = (await refreshRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      expires_in?: number;
    };

    if (!tokenJson.access_token || !tokenJson.refresh_token) {
      await client.query(
        `UPDATE private.web_sessions SET revoked_at = now() WHERE session_hash = $1`,
        [sessionHash]
      );
      await client.query("COMMIT");
      return null;
    }

    const claims = await verifyAccessJwt(tokenJson.access_token);
    if (claims.sub !== userId) {
      await client.query(
        `UPDATE private.web_sessions SET revoked_at = now() WHERE session_hash = $1`,
        [sessionHash]
      );
      await client.query("COMMIT");
      return null;
    }

    const newPair: AuthTokenPair = {
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token,
      expiresAt:
        typeof tokenJson.expires_at === "number"
          ? tokenJson.expires_at
          : Math.floor(Date.now() / 1000) + (tokenJson.expires_in ?? 3600),
    };

    const sealed = encryptWithKeyRing(
      env.sessionKeyRing,
      JSON.stringify(newPair),
      `web_session:${userId}:${sessionHash}`
    );

    await client.query(
      `UPDATE private.web_sessions
         SET ciphertext_tokens = $2,
             encryption_key_version = $3,
             auth_session_id = COALESCE($4, auth_session_id),
             aal = $5,
             refresh_lease_owner = NULL,
             refresh_lease_until = NULL,
             last_seen_at = now(),
             idle_expires_at = LEAST(
               absolute_expires_at,
               now() + ($6 || ' seconds')::interval
             )
       WHERE session_hash = $1`,
      [
        sessionHash,
        sealed.ciphertext,
        sealed.keyVersion,
        claims.sessionId,
        claims.aal,
        SESSION_IDLE_SECONDS,
      ]
    );
    await client.query("COMMIT");
    return newPair;
  } catch {
    await client.query("ROLLBACK");
    return null;
  } finally {
    client.release();
  }
}

async function resolveRawSessionSecretFromCookies(
  request?: NextRequest
): Promise<string | null> {
  if (request) {
    return (
      request.cookies.get("__Host-voyara_session")?.value ||
      request.cookies.get("voyara_session")?.value ||
      null
    );
  }
  const store = await cookies();
  return (
    store.get("__Host-voyara_session")?.value ||
    store.get("voyara_session")?.value ||
    null
  );
}

export async function getOptionalAuthenticatedSession(
  request?: NextRequest
): Promise<AuthenticatedWebSession | null> {
  let env;
  try {
    env = getServerEnv();
  } catch {
    return null;
  }
  if (!env.databaseUrl) return null;

  const rawSecret = await resolveRawSessionSecretFromCookies(request);
  if (!rawSecret) return null;

  const sessionHash = sha256Hex(rawSecret);
  const { csrfToken, csrfHash } = deriveCsrfTokenFromSessionSecret(rawSecret);

  const pool = getPrivatePgPool();
  const res = await pool.query(
    `SELECT
       ws.session_hash,
       ws.user_id,
       ws.auth_session_id,
       ws.ciphertext_tokens,
       ws.encryption_key_version,
       ws.csrf_hash,
       ws.reauth_verified_at,
       ws.aal,
       ws.recovery_scoped,
       ws.idle_expires_at,
       ws.absolute_expires_at,
       ws.revoked_at,
       (COALESCE(asec.mfa_required, false) OR EXISTS (
         SELECT 1 FROM auth.mfa_factors mf WHERE mf.user_id = ws.user_id AND mf.status::text = 'verified'
       )) AS mfa_required,
       asec.tokens_revoked_before,
       COALESCE(asec.recovery_in_progress, false) AS recovery_in_progress
     FROM private.web_sessions ws
     LEFT JOIN private.account_security asec
       ON asec.user_id = ws.user_id
     WHERE ws.session_hash = $1
       AND NOT EXISTS (SELECT 1 FROM private.admin_user_bans b WHERE b.user_id = ws.user_id)
       AND EXISTS (SELECT 1 FROM auth.sessions s WHERE s.id = ws.auth_session_id
         AND s.user_id = ws.user_id AND (s.not_after IS NULL OR s.not_after > now()))
       AND NOT EXISTS (SELECT 1 FROM private.revoked_auth_sessions ras WHERE ras.auth_session_id = ws.auth_session_id)`,
    [sessionHash]
  );

  if (res.rowCount !== 1) return null;
  const row = res.rows[0] as {
    session_hash: string;
    user_id: string;
    auth_session_id: string | null;
    ciphertext_tokens: string;
    encryption_key_version: string;
    csrf_hash: string;
    reauth_verified_at: Date | null;
    aal: "aal1" | "aal2";
    recovery_scoped: boolean;
    idle_expires_at: Date;
    absolute_expires_at: Date;
    revoked_at: Date | null;
    mfa_required: boolean;
    recovery_in_progress: boolean;
    tokens_revoked_before: Date | null;
  };

  const now = Date.now();
  if (
    row.revoked_at ||
    new Date(row.idle_expires_at).getTime() <= now ||
    new Date(row.absolute_expires_at).getTime() <= now
  ) {
    return null;
  }

  let tokens: AuthTokenPair;
  try {
    tokens = JSON.parse(
      decryptWithKeyRing(
        env.sessionKeyRing,
        row.ciphertext_tokens,
        row.encryption_key_version,
        `web_session:${row.user_id}:${sessionHash}`
      )
    ) as AuthTokenPair;
  } catch {
    return null;
  }

  if (tokens.expiresAt <= Math.floor(now / 1000) + 60) {
    const refreshed = await refreshTokensSerialized(sessionHash, row.user_id);
    if (!refreshed) return null;
    tokens = refreshed;
  } else {
    // Extend sliding idle expiry bounded by absolute cap
    await pool.query(
      `UPDATE private.web_sessions
         SET last_seen_at = now(),
             idle_expires_at = LEAST(
               absolute_expires_at,
               now() + ($2 || ' seconds')::interval
             )
       WHERE session_hash = $1 AND revoked_at IS NULL`,
      [sessionHash, SESSION_IDLE_SECONDS]
    );
  }

  let verifiedClaims;
  try { verifiedClaims = await verifyAccessJwt(tokens.accessToken); } catch { return null; }
  if (verifiedClaims.sub !== row.user_id || verifiedClaims.sessionId !== row.auth_session_id ||
      (row.tokens_revoked_before && !row.recovery_scoped &&
       verifiedClaims.issuedAtEpochSec * 1000 < new Date(row.tokens_revoked_before).getTime())) return null;

  const reauthAt = row.reauth_verified_at ? new Date(row.reauth_verified_at) : null;
  const isRecentReauth =
    reauthAt !== null && now - reauthAt.getTime() <= RECENT_REAUTH_WINDOW_MS;

  return {
    sessionHash,
    userId: row.user_id,
    authSessionId: row.auth_session_id,
    accessToken: tokens.accessToken,
    csrfToken,
    csrfHash: row.csrf_hash || csrfHash,
    aal: verifiedClaims.aal,
    mfaRequired: row.mfa_required,
    recoveryInProgress: row.recovery_in_progress,
    recoveryScoped: row.recovery_scoped,
    reauthVerifiedAt: reauthAt,
    isRecentReauth,
    idleExpiresAt: new Date(row.idle_expires_at),
    absoluteExpiresAt: new Date(row.absolute_expires_at),
  };
}

export async function requireAuthenticatedSession(
  request?: NextRequest,
  options?: {
    requireCsrf?: boolean;
    requireRecentReauth?: boolean;
    allowPendingMfaChallenge?: boolean;
    allowRecoveryScoped?: boolean;
  }
): Promise<AuthenticatedWebSession> {
  const session = await getOptionalAuthenticatedSession(request);
  if (!session) {
    throw new AppError({
      code: "UNAUTHORIZED",
      message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",
      status: 401,
    });
  }

  if (options?.requireCsrf && request) {
    verifyCsrfHeader(request, session.csrfHash, sha256Hex);
  }

  if (
    (session.recoveryScoped || session.recoveryInProgress) &&
    !options?.allowRecoveryScoped
  ) {
    throw new AppError({
      code: "MFA_RECOVERY_IN_PROGRESS",
      message:
        "Tài khoản đang trong quá trình khôi phục xác thực hai lớp. Vui lòng hoàn tất đăng ký TOTP mới.",
      status: 403,
    });
  }

  if (
    session.mfaRequired &&
    session.aal !== "aal2" &&
    !options?.allowPendingMfaChallenge
  ) {
    throw new AppError({
      code: "MFA_CHALLENGE_REQUIRED",
      message: "Tài khoản yêu cầu nhập mã xác thực hai lớp (TOTP) để tiếp tục.",
      status: 403,
    });
  }

  if (options?.requireRecentReauth && !session.isRecentReauth) {
    throw new AppError({
      code: "REAUTH_REQUIRED",
      message:
        "Thao tác nhạy cảm yêu cầu xác thực lại với Google trong vòng 5 phút gần nhất.",
      status: 403,
    });
  }

  if (request && requiresConfirmationPin(request.method, new URL(request.url).pathname)) {
    const { requireConfirmationPin } = await import("@/server/auth/confirmation-pin");
    await requireConfirmationPin(session, request.headers.get("X-Voyara-PIN"));
  }

  return session;
}

export async function revokeCurrentWebSession(
  session: AuthenticatedWebSession
): Promise<void> {
  const env = getServerEnv();
  await withPrivateTransaction(async (client) => {
    if (session.authSessionId) {
      await client.query(
        `INSERT INTO private.revoked_auth_sessions (auth_session_id, user_id, reason)
         VALUES ($1, $2, 'logout')
         ON CONFLICT (auth_session_id) DO NOTHING`,
        [session.authSessionId, session.userId]
      );
    }
    await client.query(
      `UPDATE private.web_sessions
         SET revoked_at = now()
       WHERE session_hash = $1`,
      [session.sessionHash]
    );
  });

  await fetch(`${env.supabaseUrl}/auth/v1/logout?scope=local`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      apikey: env.supabasePublishableKey,
    },
    cache: "no-store",
  }).catch(() => undefined);
}

export async function revokeAllUserWebSessions(
  session: AuthenticatedWebSession
): Promise<void> {
  const env = getServerEnv();
  await withPrivateTransaction(async (client) => {
    await client.query(
      `INSERT INTO private.account_security (user_id, tokens_revoked_before, updated_at)
       VALUES ($1, now(), now())
       ON CONFLICT (user_id) DO UPDATE
         SET tokens_revoked_before = now(),
             updated_at = now()`,
      [session.userId]
    );

    await client.query(
      `INSERT INTO private.revoked_auth_sessions (auth_session_id, user_id, reason)
       SELECT DISTINCT auth_session_id, user_id, 'logout_all'
       FROM private.web_sessions
       WHERE user_id = $1 AND auth_session_id IS NOT NULL
       ON CONFLICT (auth_session_id) DO NOTHING`,
      [session.userId]
    );

    await client.query(
      `UPDATE private.web_sessions
         SET revoked_at = now()
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [session.userId]
    );
  });

  await fetch(`${env.supabaseUrl}/auth/v1/logout?scope=global`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      apikey: env.supabasePublishableKey,
    },
    cache: "no-store",
  }).catch(() => undefined);
}
