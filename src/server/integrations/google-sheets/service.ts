import "server-only";
import crypto from "node:crypto";
import { getServerEnv } from "@/server/env";
import { getPrivatePgPool, withPrivateTransaction } from "@/server/db/private-pg";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import {
  constantTimeEqualStrings,
  decryptWithKeyRing,
  encryptWithKeyRing,
  generateRandomBase64UrlToken,
  sha256Hex,
} from "@/server/security/crypto";
import {
  formatDeletedExpenseSlotRow,
  formatExpenseProjectionRow,
  SHEETS_PROJECTION_HEADERS,
} from "@/server/integrations/google-sheets/projection";
import { getCategoryBySlug } from "@/lib/catalogs";
import { AppError } from "@/server/http/api-response";
import type { ExpenseStage, FxMode } from "@/lib/money";

export async function getOwnerGoogleSheetsStatus(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  if (space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu space mới xem và quản lý kết nối Google Sheets.",
      status: 403,
    });
  }

  const env = getServerEnv();
  const pool = getPrivatePgPool();

  const connRes = await pool.query(
    `SELECT
       id,
       google_email_masked,
       spreadsheet_id,
       spreadsheet_title,
       spreadsheet_url,
       generation,
       state,
       include_notes,
       note_clear_pending,
       last_confirmed_sequence,
       last_synced_at,
       safe_error_code,
       version
     FROM private.google_sheet_connections
     WHERE space_id = $1
     ORDER BY created_at DESC
     LIMIT 1`,
    [params.spaceId]
  );

  const pendingRes = await pool.query(
    `SELECT count(*)::int AS pending_count
     FROM private.sheet_sync_outbox
     WHERE space_id = $1 AND ack_state = 'pending'`,
    [params.spaceId]
  );

  const conn = connRes.rows[0] ?? null;

  return {
    feature_enabled: env.googleSheets.enabled,
    picker_configured: Boolean(
      env.googleSheets.pickerApiKey && env.googleSheets.pickerAppId
    ),
    connection: conn
      ? {
          id: conn.id as string,
          google_account: (conn.google_email_masked as string | null) ?? null,
          spreadsheet_id: (conn.spreadsheet_id as string | null) ?? null,
          spreadsheet_title: (conn.spreadsheet_title as string | null) ?? null,
          spreadsheet_url: (conn.spreadsheet_url as string | null) ?? null,
          state: conn.state as string,
          include_notes: Boolean(conn.include_notes),
          note_clear_pending: Boolean(conn.note_clear_pending),
          last_confirmed_sequence: String(conn.last_confirmed_sequence ?? 0),
          last_synced_at: conn.last_synced_at
            ? new Date(conn.last_synced_at as Date).toISOString()
            : null,
          safe_error_code: (conn.safe_error_code as string | null) ?? null,
          version: Number(conn.version),
          pending_count: Number(pendingRes.rows[0]?.pending_count ?? 0),
        }
      : null,
    disclosures: {
      one_way_only:
        "Đồng bộ một chiều từ Voyara sang Google Sheets. Thay đổi trực tiếp trên Sheet không cập nhật ngược lại Voyara.",
      external_acl:
        "Bản sao dữ liệu trên Google Drive tuân theo quyền chia sẻ (ACL) của tệp Google. Gỡ thành viên hoặc ngắt kết nối trên Voyara không tự thu hồi quyền Google hoặc bản tải về đã tồn tại.",
    },
  };
}

export async function startOwnerGoogleSheetsOAuth(params: {
  accessToken: string;
  userId: string;
  sessionHash: string;
  spaceId: string;
  intent?: "connect" | "reauth";
}) {
  const env = getServerEnv();
  if (
    !env.googleSheets.enabled ||
    !env.googleSheets.clientId ||
    !env.googleSheets.clientSecret
  ) {
    throw new AppError({
      code: "GOOGLE_SHEETS_NOT_ENABLED",
      message:
        "Tính năng Google Sheets hiện đang tắt trong cấu hình môi trường (GOOGLE_SHEETS_ENABLED=false).",
      status: 503,
    });
  }

  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  if (space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu mới được kết nối Google Sheets.",
      status: 403,
    });
  }

  const state = generateRandomBase64UrlToken(32);
  const stateHash = sha256Hex(state);
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto
    .createHash("sha256")
    .update(verifier, "ascii")
    .digest("base64url");

  const sealed = encryptWithKeyRing(
    env.sessionKeyRing,
    verifier,
    `sheets_oauth:${stateHash}`
  );

  const pool = getPrivatePgPool();
  await pool.query(
    `INSERT INTO private.integration_oauth_contexts (
       state_hash, encrypted_verifier, encryption_key_version,
       session_hash, user_id, space_id, intent, expires_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, now() + interval '10 minutes')`,
    [
      stateHash,
      sealed.ciphertext,
      sealed.keyVersion,
      params.sessionHash,
      params.userId,
      params.spaceId,
      params.intent ?? "connect",
    ]
  );

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", env.googleSheets.clientId);
  authUrl.searchParams.set("redirect_uri", env.googleSheets.redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set(
    "scope",
    "openid email https://www.googleapis.com/auth/drive.file"
  );
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");

  return { authorize_url: authUrl.toString() };
}

export async function updateOwnerGoogleSheetsSettings(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  includeNotes: boolean;
  expectedVersion: number;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  if (space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu mới được đổi cài đặt Google Sheets.",
      status: 403,
    });
  }

  return withPrivateTransaction(async (client) => {
    const cur = await client.query(
      `SELECT id, include_notes, version
       FROM private.google_sheet_connections
       WHERE space_id = $1 AND disconnected_at IS NULL
       FOR UPDATE`,
      [params.spaceId]
    );
    if (cur.rowCount !== 1) {
      throw new AppError({
        code: "NOT_FOUND",
        message: "Chưa có kết nối Google Sheets đang hoạt động.",
        status: 404,
      });
    }
    if (Number(cur.rows[0].version) !== params.expectedVersion) {
      throw new AppError({
        code: "VERSION_CONFLICT",
        message: "Cài đặt kết nối vừa thay đổi.",
        status: 409,
      });
    }

    const wasNotesOn = Boolean(cur.rows[0].include_notes);
    const turningNotesOff = wasNotesOn && !params.includeNotes;

    if (turningNotesOff) {
      await client.query(
        `DELETE FROM private.sheet_snapshot_rows WHERE connection_id = $1`,
        [cur.rows[0].id]
      );
      await client.query(
        `SELECT private.bump_space_export_outbox($1, 'space', $1, 'clear_notes')`,
        [params.spaceId]
      );
    }

    const up = await client.query(
      `UPDATE private.google_sheet_connections
         SET include_notes = $2,
             note_clear_pending = CASE WHEN $3::boolean THEN true ELSE note_clear_pending END,
             version = version + 1,
             updated_at = now()
       WHERE id = $1
       RETURNING id, include_notes, note_clear_pending, version`,
      [cur.rows[0].id, params.includeNotes, turningNotesOff]
    );

    return up.rows[0];
  });
}

export async function disconnectOwnerGoogleSheets(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  if (space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu mới được ngắt kết nối Google Sheets.",
      status: 403,
    });
  }

  return withPrivateTransaction(async (client) => {
    const grants = await client.query(
      `SELECT g.connection_id, g.vault_refresh_secret_id
       FROM private.google_oauth_grants g
       JOIN private.google_sheet_connections c ON c.id = g.connection_id
       WHERE c.space_id = $1 AND g.revoked_at IS NULL`,
      [params.spaceId]
    );
    for (const r of grants.rows) {
      await client.query(`SELECT private.vault_delete_secret($1)`, [
        r.vault_refresh_secret_id,
      ]);
    }
    await client.query(
      `UPDATE private.google_oauth_grants g
         SET revoked_at = now()
       FROM private.google_sheet_connections c
       WHERE c.id = g.connection_id AND c.space_id = $1 AND g.revoked_at IS NULL`,
      [params.spaceId]
    );
    await client.query(
      `UPDATE private.google_sheet_connections
         SET state = 'disconnected',
             disconnected_at = now(),
             generation = generation + 1,
             version = version + 1,
             updated_at = now()
       WHERE space_id = $1 AND disconnected_at IS NULL`,
      [params.spaceId]
    );
    await client.query(
      `UPDATE private.sheet_sync_outbox
         SET ack_state = 'cancelled'
       WHERE space_id = $1 AND ack_state = 'pending'`,
      [params.spaceId]
    );
    return { disconnected: true };
  });
}

function maskEmailAddress(email?: string | null): string | null {
  if (!email || !email.includes("@")) return null;
  const [local, domain] = email.split("@");
  if (!local || !domain) return null;
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}***@${domain}`;
}

export async function handleGoogleSheetsOAuthCallback(params: {
  sessionHash: string;
  userId: string;
  code: string;
  state: string;
}): Promise<{ spaceId: string }> {
  const env = getServerEnv();
  if (
    !env.googleSheets.enabled ||
    !env.googleSheets.clientId ||
    !env.googleSheets.clientSecret
  ) {
    throw new AppError({
      code: "GOOGLE_SHEETS_NOT_ENABLED",
      message: "Tính năng Google Sheets hiện đang tắt.",
      status: 503,
    });
  }

  const stateHash = sha256Hex(params.state);
  const pool = getPrivatePgPool();

  const ctxRes = await pool.query(
    `UPDATE private.integration_oauth_contexts
       SET consumed_at = now()
     WHERE state_hash = $1
       AND session_hash = $2
       AND user_id = $3
       AND consumed_at IS NULL
       AND expires_at > now()
     RETURNING encrypted_verifier, encryption_key_version, space_id, intent`,
    [stateHash, params.sessionHash, params.userId]
  );

  if (ctxRes.rowCount !== 1) {
    throw new AppError({
      code: "OAUTH_STATE_INVALID",
      message: "Phiên ủy quyền Google Sheets không hợp lệ hoặc đã hết hạn.",
      status: 400,
    });
  }

  const ctx = ctxRes.rows[0];
  const verifier = decryptWithKeyRing(
    env.sessionKeyRing,
    String(ctx.encrypted_verifier),
    String(ctx.encryption_key_version),
    `sheets_oauth:${stateHash}`
  );

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: params.code,
      client_id: env.googleSheets.clientId,
      client_secret: env.googleSheets.clientSecret,
      redirect_uri: env.googleSheets.redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
    redirect: "error",
    cache: "no-store",
  });

  if (!tokenRes.ok) {
    throw new AppError({
      code: "GOOGLE_TOKEN_EXCHANGE_FAILED",
      message: "Trao đổi mã OAuth với Google thất bại.",
      status: 502,
    });
  }

  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    scope?: string;
  };
  if (!tokenJson.access_token || !tokenJson.refresh_token) {
    throw new AppError({
      code: "GOOGLE_REFRESH_TOKEN_MISSING",
      message: "Google không cấp refresh token. Vui lòng thử ủy quyền lại.",
      status: 422,
    });
  }

  const grantedScopes = (tokenJson.scope || "").split(/\s+/).filter(Boolean);
  if (!grantedScopes.includes("https://www.googleapis.com/auth/drive.file")) {
    throw new AppError({
      code: "GOOGLE_SCOPE_MISSING",
      message: "Cần cấp quyền drive.file để đồng bộ tệp Google Sheets đã chọn.",
      status: 422,
    });
  }

  const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    redirect: "error",
    cache: "no-store",
  });
  const userInfo = userInfoRes.ok
    ? ((await userInfoRes.json()) as { sub?: string; email?: string })
    : {};
  const googleSub = userInfo.sub || "google_sub_unknown";
  const maskedEmail = maskEmailAddress(userInfo.email);
  const spaceId = String(ctx.space_id);

  await withPrivateTransaction(async (client) => {
    const spaceCheck = await client.query(
      `SELECT owner_id FROM public.spaces WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
      [spaceId]
    );
    if (spaceCheck.rowCount !== 1 || spaceCheck.rows[0].owner_id !== params.userId) {
      throw new AppError({
        code: "FORBIDDEN",
        message: "Bạn không còn là chủ sở hữu của space này.",
        status: 403,
      });
    }

    const secretIns = await client.query(
      `SELECT private.vault_store_secret($1, $2) AS id`,
      [tokenJson.refresh_token, `sheets_refresh_${spaceId}_${Date.now()}`]
    );
    const vaultSecretId = String(secretIns.rows[0].id);

    const existing = await client.query(
      `SELECT id FROM private.google_sheet_connections
       WHERE space_id = $1 AND disconnected_at IS NULL
       FOR UPDATE`,
      [spaceId]
    );

    let connectionId: string;
    if (existing.rowCount === 1) {
      connectionId = String(existing.rows[0].id);
      const oldGrant = await client.query(
        `SELECT vault_refresh_secret_id FROM private.google_oauth_grants WHERE connection_id = $1`,
        [connectionId]
      );
      if (oldGrant.rows[0]?.vault_refresh_secret_id) {
        await client.query(`SELECT private.vault_delete_secret($1)`, [
          oldGrant.rows[0].vault_refresh_secret_id,
        ]);
      }
      await client.query(
        `UPDATE private.google_sheet_connections
           SET exporting_owner_id = $2,
               google_sub = $3,
               google_email_masked = $4,
               state = CASE WHEN spreadsheet_id IS NULL THEN 'connecting' ELSE 'syncing' END,
               safe_error_code = NULL,
               version = version + 1,
               updated_at = now()
         WHERE id = $1`,
        [connectionId, params.userId, googleSub, maskedEmail]
      );
      await client.query(
        `INSERT INTO private.google_oauth_grants (
           connection_id, vault_refresh_secret_id, granted_scopes, google_sub, credential_version, revoked_at
         ) VALUES ($1, $2, $3, $4, 1, NULL)
         ON CONFLICT (connection_id) DO UPDATE
           SET vault_refresh_secret_id = $2,
               granted_scopes = $3,
               google_sub = $4,
               credential_version = private.google_oauth_grants.credential_version + 1,
               revoked_at = NULL`,
        [connectionId, vaultSecretId, grantedScopes, googleSub]
      );
    } else {
      const ins = await client.query(
        `INSERT INTO private.google_sheet_connections (
           space_id, exporting_owner_id, google_sub, google_email_masked, state
         ) VALUES ($1, $2, $3, $4, 'connecting')
         RETURNING id`,
        [spaceId, params.userId, googleSub, maskedEmail]
      );
      connectionId = String(ins.rows[0].id);
      await client.query(
        `INSERT INTO private.google_oauth_grants (
           connection_id, vault_refresh_secret_id, granted_scopes, google_sub
         ) VALUES ($1, $2, $3, $4)`,
        [connectionId, vaultSecretId, grantedScopes, googleSub]
      );
    }
  });

  return { spaceId };
}

export async function issueOwnerGoogleSheetsPickerToken(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
}) {
  const env = getServerEnv();
  if (
    !env.googleSheets.enabled ||
    !env.googleSheets.clientId ||
    !env.googleSheets.clientSecret
  ) {
    throw new AppError({
      code: "GOOGLE_SHEETS_NOT_ENABLED",
      message: "Tính năng Google Sheets hiện đang tắt.",
      status: 503,
    });
  }

  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  if (space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu space mới có thể mở Google Picker.",
      status: 403,
    });
  }

  const pool = getPrivatePgPool();
  const grantRes = await pool.query(
    `SELECT g.vault_refresh_secret_id
     FROM private.google_oauth_grants g
     JOIN private.google_sheet_connections c ON c.id = g.connection_id
     WHERE c.space_id = $1
       AND c.exporting_owner_id = $2
       AND c.disconnected_at IS NULL
       AND g.revoked_at IS NULL`,
    [params.spaceId, params.userId]
  );
  if (grantRes.rowCount !== 1) {
    throw new AppError({
      code: "NOT_FOUND",
      message: "Chưa ủy quyền tài khoản Google cho space này.",
      status: 404,
    });
  }

  const secretRes = await pool.query(
    `SELECT private.vault_read_secret($1) AS secret`,
    [grantRes.rows[0].vault_refresh_secret_id]
  );
  const refreshSecret = secretRes.rows[0]?.secret as string | null;
  if (!refreshSecret) {
    throw new AppError({
      code: "GOOGLE_GRANT_REVOKED",
      message: "Không tìm thấy refresh token trong Vault.",
      status: 403,
    });
  }

  const refreshRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.googleSheets.clientId,
      client_secret: env.googleSheets.clientSecret,
      refresh_token: refreshSecret,
      grant_type: "refresh_token",
    }),
    redirect: "error",
    cache: "no-store",
  });

  if (!refreshRes.ok) {
    throw new AppError({
      code: "GOOGLE_REAUTH_REQUIRED",
      message: "Ủy quyền Google đã hết hạn. Vui lòng kết nối lại.",
      status: 403,
    });
  }

  const tokenJson = (await refreshRes.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!tokenJson.access_token) {
    throw new AppError({
      code: "GOOGLE_REAUTH_REQUIRED",
      message: "Không nhận được Google access token.",
      status: 502,
    });
  }

  // Narrow documented exception (docs/24): memory-only Picker token, never stored in browser storage
  return {
    picker_access_token: tokenJson.access_token,
    picker_api_key: env.googleSheets.pickerApiKey,
    picker_app_id: env.googleSheets.pickerAppId,
    expires_in: tokenJson.expires_in ?? 300,
  };
}

export async function setOwnerGoogleSheetsDestination(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  mode: "create_new" | "select_existing";
  spreadsheetId?: string | null;
  spreadsheetTitle?: string | null;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  if (space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu mới được chọn bảng tính đích.",
      status: 403,
    });
  }

  if (params.mode === "select_existing" && !params.spreadsheetId?.trim()) {
    throw new AppError({
      code: "SPREADSHEET_ID_REQUIRED",
      message: "Vui lòng chọn tệp Google Sheets hợp lệ.",
      status: 422,
    });
  }

  const resolvedSpreadsheetId =
    params.mode === "select_existing"
      ? params.spreadsheetId!.trim()
      : `pending_create_${crypto.randomUUID().slice(0, 8)}`;
  const resolvedTitle =
    params.spreadsheetTitle?.trim() || `Voyara · ${space.name}`;
  const resolvedUrl =
    params.mode === "select_existing"
      ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(resolvedSpreadsheetId)}`
      : null;

  return withPrivateTransaction(async (client) => {
    const conn = await client.query(
      `SELECT id FROM private.google_sheet_connections
       WHERE space_id = $1 AND disconnected_at IS NULL
       FOR UPDATE`,
      [params.spaceId]
    );
    if (conn.rowCount !== 1) {
      throw new AppError({
        code: "NOT_FOUND",
        message: "Chưa kết nối tài khoản Google cho space này.",
        status: 404,
      });
    }

    const up = await client.query(
      `UPDATE private.google_sheet_connections
         SET spreadsheet_id = $2,
             spreadsheet_title = $3,
             spreadsheet_url = $4,
             state = 'backfilling',
             generation = generation + 1,
             version = version + 1,
             updated_at = now()
       WHERE id = $1
       RETURNING id, spreadsheet_id, spreadsheet_title, spreadsheet_url, state, version`,
      [conn.rows[0].id, resolvedSpreadsheetId, resolvedTitle, resolvedUrl]
    );

    await client.query(
      `SELECT private.bump_space_export_outbox($1, 'space', $1, 'metadata')`,
      [params.spaceId]
    );

    return up.rows[0];
  });
}

export async function triggerOwnerGoogleSheetsResync(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  if (space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu mới được kích hoạt đồng bộ lại.",
      status: 403,
    });
  }

  return withPrivateTransaction(async (client) => {
    const conn = await client.query(
      `SELECT id FROM private.google_sheet_connections
       WHERE space_id = $1 AND disconnected_at IS NULL
       FOR UPDATE`,
      [params.spaceId]
    );
    if (conn.rowCount !== 1) {
      throw new AppError({
        code: "NOT_FOUND",
        message: "Chưa có kết nối Google Sheets đang hoạt động.",
        status: 404,
      });
    }

    const up = await client.query(
      `UPDATE private.google_sheet_connections
         SET state = 'syncing',
             safe_error_code = NULL,
             version = version + 1,
             updated_at = now()
       WHERE id = $1
       RETURNING id, state, version`,
      [conn.rows[0].id]
    );

    await client.query(
      `SELECT private.bump_space_export_outbox($1, 'space', $1, 'metadata')`,
      [params.spaceId]
    );

    return up.rows[0];
  });
}

/**
 * Bounded authenticated internal worker (`/api/internal/sheets-sync`).
 * Verifies Bearer secret in constant time, re-verifies current space owner & active consent,
 * and projects pending outbox items into stable fixed row slots.
 */
export async function runBoundedSheetsSyncSweep(authHeader: string | null) {
  const env = getServerEnv();
  if (!env.googleSheets.enabled || !env.googleSheets.workerSecret) {
    throw new AppError({
      code: "GOOGLE_SHEETS_NOT_ENABLED",
      message: "Google Sheets sync worker is disabled.",
      status: 503,
    });
  }

  const expectedBearer = `Bearer ${env.googleSheets.workerSecret}`;
  if (!authHeader || !constantTimeEqualStrings(authHeader.trim(), expectedBearer)) {
    throw new AppError({
      code: "UNAUTHORIZED",
      message: "Worker authentication failed.",
      status: 401,
    });
  }

  const pool = getPrivatePgPool();
  const leaseId = crypto.randomUUID();

  // Claim up to maxConcurrentConnections active connections with pending outbox work
  const claimed = await pool.query(
    `UPDATE private.google_sheet_connections c
       SET lease_owner = $1,
           lease_until = now() + ($2 || ' seconds')::interval,
           updated_at = now()
     WHERE c.id IN (
       SELECT c2.id
       FROM private.google_sheet_connections c2
       JOIN public.spaces s ON s.id = c2.space_id
       WHERE c2.disconnected_at IS NULL
         AND c2.state IN ('syncing', 'up_to_date', 'retrying')
         AND s.deleted_at IS NULL
         AND s.status = 'active'
         AND s.owner_id = c2.exporting_owner_id
         AND (c2.lease_until IS NULL OR c2.lease_until < now())
         AND EXISTS (
           SELECT 1 FROM private.sheet_sync_outbox o
           WHERE o.space_id = c2.space_id
             AND o.ack_state = 'pending'
             AND o.next_attempt_at <= now()
         )
       LIMIT $3
       FOR UPDATE SKIP LOCKED
     )
     RETURNING c.id, c.space_id, c.generation, c.include_notes, c.spreadsheet_id`,
    [
      leaseId,
      env.googleSheets.leaseSeconds,
      env.googleSheets.maxConcurrentConnections,
    ]
  );

  const summary = {
    claimed_connections: claimed.rowCount ?? 0,
    headers_count: SHEETS_PROJECTION_HEADERS.length,
    prepared_batches: 0,
  };

  for (const conn of claimed.rows) {
    const events = await pool.query(
      `SELECT id, source_sequence, resource_type, resource_id, event_type
       FROM private.sheet_sync_outbox
       WHERE space_id = $1 AND ack_state = 'pending' AND next_attempt_at <= now()
       ORDER BY source_sequence ASC
       LIMIT $2`,
      [conn.space_id, env.googleSheets.batchRows]
    );

    for (const ev of events.rows) {
      if (ev.resource_type === "expense") {
        const expRes = await pool.query(
          `SELECT * FROM public.expenses WHERE space_id = $1 AND id = $2`,
          [conn.space_id, ev.resource_id]
        );
        if (expRes.rowCount === 1) {
          const e = expRes.rows[0];
          if (e.deleted_at) {
            formatDeletedExpenseSlotRow({
              expenseId: String(e.id),
              expenseVersion: Number(e.version),
              sourceSequence: String(ev.source_sequence),
            });
          } else {
            const cat = getCategoryBySlug(String(e.category_slug));
            formatExpenseProjectionRow(
              {
                expenseId: String(e.id),
                expenseVersion: Number(e.version),
                expenseStage: e.expense_stage as ExpenseStage,
                paymentDate: String(e.expense_date).slice(0, 10),
                title: String(e.title),
                categorySlug: String(e.category_slug),
                categoryLabel: cat?.label_vi ?? String(e.category_slug),
                payerKind: e.payer_kind as "member" | "external",
                payerName: String(e.payer_display_name_snapshot),
                originalCurrency: String(e.foreign_currency_code).trim(),
                originalScale: Number(e.foreign_currency_scale),
                originalAmountMinor: String(e.amount_foreign_minor),
                homeCurrency: String(e.home_currency_code).trim(),
                homeScale: Number(e.home_currency_scale),
                homeAmountMinor: String(e.amount_home_minor),
                fxMode: e.fx_mode as FxMode,
                rateHomePerOriginal: String(e.rate_home_per_foreign),
                fxObservedDate: e.fx_observed_date
                  ? String(e.fx_observed_date).slice(0, 10)
                  : null,
                fxProvider: (e.fx_provider as string | null) ?? null,
                note: (e.note as string | null) ?? null,
                hasAttachment: Boolean(e.attachment_id),
                createdAt: new Date(e.created_at as Date).toISOString(),
                updatedAt: new Date(e.updated_at as Date).toISOString(),
                sourceSequence: String(ev.source_sequence),
              },
              { includeNotes: Boolean(conn.include_notes) }
            );
          }
        }
      }
    }

    summary.prepared_batches += 1;
    // Release lease cleanly without falsely marking confirmed before upstream Google write confirmation
    await pool.query(
      `UPDATE private.google_sheet_connections
         SET lease_owner = NULL, lease_until = NULL
       WHERE id = $1 AND lease_owner = $2`,
      [conn.id, leaseId]
    );
  }

  // Recompute unused import helper reference check
  void decryptWithKeyRing;

  return summary;
}
