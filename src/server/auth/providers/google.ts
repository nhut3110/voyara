import "server-only";
import crypto from "node:crypto";
import { getServerEnv } from "@/server/env";
import { getPrivatePgPool } from "@/server/db/private-pg";
import {
  constantTimeEqualStrings,
  decryptWithKeyRing,
  encryptWithKeyRing,
  generateRandomBase64UrlToken,
  sha256Hex,
} from "@/server/security/crypto";
import {
  verifyAccessJwt,
  normalizeSupabaseAuthUser,
} from "@/server/auth/identity";
import type {
  AuthCallbackContext,
  AuthCallbackResult,
  AuthProviderAdapter,
  AuthStartContext,
} from "@/server/auth/providers/registry";
import { AppError } from "@/server/http/api-response";

export function sanitizeInternalReturnPath(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "/spaces";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\\\u0000-\u0020\u007f]/.test(trimmed) ||
    trimmed.includes("://") ||
    trimmed.startsWith("/api/")
  ) {
    return "/spaces";
  }
  return trimmed.slice(0, 500);
}

function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto
    .createHash("sha256")
    .update(verifier, "ascii")
    .digest("base64url");
  return { verifier, challenge };
}

export const googleAuthAdapter: AuthProviderAdapter = {
  id: "google",
  label: "Tiếp tục với Google",

  async start(ctx: AuthStartContext) {
    const env = getServerEnv();
    const pool = getPrivatePgPool();

    const state = generateRandomBase64UrlToken(32);
    const stateHash = sha256Hex(state);
    const browserNonce = generateRandomBase64UrlToken(32);
    const browserNonceHash = sha256Hex(browserNonce);
    const { verifier, challenge } = createPkcePair();
    const returnPath = sanitizeInternalReturnPath(ctx.returnPath);

    const sealedVerifier = encryptWithKeyRing(
      env.sessionKeyRing,
      verifier,
      `oauth_pkce:${stateHash}`
    );

    await pool.query(
      `INSERT INTO private.oauth_contexts (
        state_hash,
        encrypted_verifier,
        encryption_key_version,
        browser_nonce_hash,
        session_hash,
        intent,
        expected_user_id,
        expected_provider_sub,
        return_path,
        expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + interval '10 minutes')`,
      [
        stateHash,
        sealedVerifier.ciphertext,
        sealedVerifier.keyVersion,
        browserNonceHash,
        ctx.currentSessionHash ?? null,
        ctx.intent,
        ctx.expectedUserId ?? null,
        ctx.expectedProviderSub ?? null,
      returnPath,
      ]
    );

    const callbackUrl = new URL("/auth/callback", ctx.requestOrigin);

    const authorizeUrl = new URL("/auth/v1/authorize", env.supabaseUrl);
    authorizeUrl.searchParams.set("provider", "google");
    authorizeUrl.searchParams.set("redirect_to", callbackUrl.toString());
    authorizeUrl.searchParams.set("code_challenge", challenge);
    authorizeUrl.searchParams.set("code_challenge_method", "s256");

    if (ctx.intent === "reauth") {
      authorizeUrl.searchParams.set("prompt", "consent select_account");
      authorizeUrl.searchParams.set("max_age", "0");
    }

    return {
      authorizeUrl: authorizeUrl.toString(),
      // Keep app correlation state in the HttpOnly cookie, so redirect_to remains
      // an exact allowlisted callback with no query wildcard requirement.
      browserNonce: `${state}.${browserNonce}`,
    };
  },

  async completeCallback(ctx: AuthCallbackContext): Promise<AuthCallbackResult> {
    const env = getServerEnv();
    const pool = getPrivatePgPool();

    if (!ctx.code || !ctx.state || !ctx.browserNonce) {
      throw new AppError({
        code: "OAUTH_CALLBACK_INVALID",
        message: "Thiếu thông tin xác thực từ Google callback.",
        status: 400,
      });
    }

    const stateHash = sha256Hex(ctx.state);
    const incomingNonceHash = sha256Hex(ctx.browserNonce);

    // Atomically consume one-use state record if unexpired
    const consumeRes = await pool.query(
      `UPDATE private.oauth_contexts
         SET consumed_at = now()
       WHERE state_hash = $1
         AND consumed_at IS NULL
         AND expires_at > now()
         AND browser_nonce_hash = $2
       RETURNING *`,
      [stateHash, incomingNonceHash]
    );

    if (consumeRes.rowCount !== 1) {
      throw new AppError({
        code: "OAUTH_STATE_INVALID_OR_EXPIRED",
        message: "Phiên đăng nhập Google đã hết hạn hoặc bị sử dụng lại. Vui lòng thử lại.",
        status: 400,
      });
    }

    const row = consumeRes.rows[0] as {
      encrypted_verifier: string;
      encryption_key_version: string;
      browser_nonce_hash: string;
      session_hash: string | null;
      intent: "sign_in" | "reauth";
      expected_user_id: string | null;
      expected_provider_sub: string | null;
      return_path: string;
      created_at: Date;
    };

    if (!constantTimeEqualStrings(incomingNonceHash, row.browser_nonce_hash)) {
      throw new AppError({
        code: "OAUTH_BROWSER_CORRELATION_MISMATCH",
        message: "Trình duyệt không khớp với phiên bắt đầu đăng nhập Google.",
        status: 403,
      });
    }

    const codeVerifier = decryptWithKeyRing(
      env.sessionKeyRing,
      row.encrypted_verifier,
      row.encryption_key_version,
      `oauth_pkce:${stateHash}`
    );

    // Server-side PKCE code exchange with Supabase Auth
    const tokenRes = await fetch(
      `${env.supabaseUrl}/auth/v1/token?grant_type=pkce`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: env.supabasePublishableKey,
        },
        body: JSON.stringify({
          auth_code: ctx.code,
          code_verifier: codeVerifier,
        }),
        redirect: "manual",
        cache: "no-store",
      }
    );

    if (!tokenRes.ok) {
      throw new AppError({
        code: "OAUTH_TOKEN_EXCHANGE_FAILED",
        message: "Không thể hoàn tất trao đổi mã xác thực Google.",
        status: 401,
      });
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      expires_in?: number;
      user?: Record<string, unknown>;
    };

    if (!tokenJson.access_token || !tokenJson.refresh_token) {
      throw new AppError({
        code: "OAUTH_TOKEN_EXCHANGE_FAILED",
        message: "Phản hồi xác thực không hợp lệ.",
        status: 401,
      });
    }

    const claims = await verifyAccessJwt(tokenJson.access_token);

    // Verify canonical user record directly from Supabase Auth server
    const userRes = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        apikey: env.supabasePublishableKey,
      },
      redirect: "manual",
      cache: "no-store",
    });

    if (!userRes.ok) {
      throw new AppError({
        code: "OAUTH_USER_VERIFY_FAILED",
        message: "Không thể xác minh danh tính tài khoản Google.",
        status: 401,
      });
    }

    const verifiedUserJson = (await userRes.json()) as {
      id: string;
      email?: string | null;
      user_metadata?: Record<string, unknown>;
      identities?: Array<{
        provider?: string;
        id?: string;
        identity_data?: Record<string, unknown>;
      }>;
    };

    if (verifiedUserJson.id !== claims.sub) {
      throw new AppError({
        code: "OAUTH_SUBJECT_MISMATCH",
        message: "Danh tính mã xác thực không đồng nhất.",
        status: 401,
      });
    }

    const identity = normalizeSupabaseAuthUser(
      verifiedUserJson,
      "google",
      claims
    );

    // Enforce R-02 reauth proof invariants when intent = 'reauth'
    if (row.intent === "reauth") {
      if (
        !row.expected_user_id ||
        identity.authUserId !== row.expected_user_id ||
        (row.expected_provider_sub &&
          identity.providerSubject !== row.expected_provider_sub)
      ) {
        throw new AppError({
          code: "REAUTH_IDENTITY_MISMATCH",
          message:
            "Tài khoản Google vừa xác thực không khớp với tài khoản đang đăng nhập.",
          status: 403,
        });
      }

      // JWT iat changes on refresh and is not proof of fresh authentication.
      const freshSession = await pool.query(
        `SELECT 1 FROM auth.sessions s
         WHERE s.id = $1 AND s.user_id = $2
           AND s.created_at >= $3::timestamptz - interval '5 seconds'
           AND (s.not_after IS NULL OR s.not_after > now())
           AND EXISTS (
             SELECT 1 FROM private.web_sessions ws
             WHERE ws.session_hash = $4 AND ws.user_id = $2
               AND ws.revoked_at IS NULL
               AND ws.absolute_expires_at > now() AND ws.idle_expires_at > now()
               AND ws.auth_session_id IS DISTINCT FROM s.id
           )`,
        [identity.authSessionId, identity.authUserId, row.created_at, row.session_hash]
      );
      if (freshSession.rowCount !== 1) {
        throw new AppError({
          code: "REAUTH_PROOF_NOT_FRESH",
          message: "Bằng chứng xác thực lại chưa đủ mới. Vui lòng thử lại.",
          status: 403,
        });
      }
    }

    const expiresAt =
      typeof tokenJson.expires_at === "number"
        ? tokenJson.expires_at
        : Math.floor(Date.now() / 1000) + (tokenJson.expires_in ?? 3600);

    return {
      identity,
      tokens: {
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresAt,
      },
      intent: row.intent,
      returnPath: sanitizeInternalReturnPath(row.return_path),
      sessionHashToUpgrade: row.session_hash,
    };
  },
};
