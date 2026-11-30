import "server-only";
import { createUserSupabaseClient } from "@/server/db/supabase";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { getServerEnv } from "@/server/env";
import {
  decryptWithKeyRing,
  encryptWithKeyRing,
  generateRandomBase64UrlToken,
  sha256Hex,
} from "@/server/security/crypto";
import { AppError } from "@/server/http/api-response";

export async function listPendingInvitationsForOwner(params: {
  accessToken: string;
  spaceId: string;
}) {
  const supabase = createUserSupabaseClient(params.accessToken);
  const { data, error } = await supabase
    .from("space_invitations")
    .select(
      "id, space_id, role, max_uses, used_count, target_email, created_by, created_at, expires_at, consumed_by, consumed_at, revoked_at"
    )
    .eq("space_id", params.spaceId)
    .is("consumed_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function createShareLinkInvitation(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  role: "viewer" | "editor";
  maxUses?: number;
  targetEmail?: string | null;
  expiresInDays?: number;
  requestOrigin: string;
}) {
  const pool = getPrivatePgPool();
  const rl = await pool.query(
    `SELECT * FROM private.consume_rate_limit($1, 10, 3600)`,
    [`invite_create:owner:${params.userId}`]
  );
  if (!rl.rows[0]?.allowed) {
    throw new AppError({
      code: "RATE_LIMITED",
      message: "Bạn đã tạo tối đa 10 liên kết mời trong 1 giờ qua.",
      status: 429,
      retryAfterSeconds: rl.rows[0]?.retry_after_seconds ?? 300,
    });
  }

  const rawToken = generateRandomBase64UrlToken(32); // 256-bit bearer token
  const tokenHash = sha256Hex(rawToken);

  const supabase = createUserSupabaseClient(params.accessToken);
  const { data, error } = await supabase.rpc("rpc_create_invitation", {
    p_space_id: params.spaceId,
    p_role: params.role,
    p_token_hash: tokenHash,
    p_max_uses: params.maxUses ?? 1,
    p_target_email: params.targetEmail ?? null,
    p_expires_in_days: params.expiresInDays ?? 7,
  });

  if (error) {
    throw new Error(error.message);
  }

  const shareUrl = `${params.requestOrigin}/invites/accept#token=${rawToken}`;
  return {
    invitation: data,
    share_url: shareUrl,
    raw_token: rawToken,
  };
}

export async function rotateShareLinkInvitation(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  invitationId: string;
  requestOrigin: string;
}) {
  const pool = getPrivatePgPool();
  const rl = await pool.query(
    `SELECT * FROM private.consume_rate_limit($1, 5, 3600)`,
    [`invite_rotate:${params.invitationId}`]
  );
  if (!rl.rows[0]?.allowed) {
    throw new AppError({
      code: "RATE_LIMITED",
      message: "Đã vượt giới hạn làm mới liên kết mời (5 lần/giờ).",
      status: 429,
      retryAfterSeconds: rl.rows[0]?.retry_after_seconds ?? 300,
    });
  }

  const rawToken = generateRandomBase64UrlToken(32);
  const tokenHash = sha256Hex(rawToken);

  const supabase = createUserSupabaseClient(params.accessToken);
  const { data, error } = await supabase.rpc("rpc_rotate_invitation", {
    p_space_id: params.spaceId,
    p_invitation_id: params.invitationId,
    p_new_token_hash: tokenHash,
  });

  if (error) {
    throw new Error(error.message);
  }

  return {
    invitation: data,
    share_url: `${params.requestOrigin}/invites/accept#token=${rawToken}`,
    raw_token: rawToken,
  };
}

export async function storePreAuthInviteContext(rawToken: string): Promise<{
  rawHandle: string;
}> {
  const env = getServerEnv();
  const pool = getPrivatePgPool();
  const rawHandle = generateRandomBase64UrlToken(32);
  const handleHash = sha256Hex(rawHandle);
  const sealed = encryptWithKeyRing(
    env.inviteContextKeyRing,
    rawToken.trim(),
    `invite_ctx:${handleHash}`
  );

  await pool.query(
    `INSERT INTO private.invite_contexts (
       handle_hash, encrypted_token, encryption_key_version, expires_at
     ) VALUES ($1, $2, $3, now() + interval '15 minutes')`,
    [handleHash, sealed.ciphertext, sealed.keyVersion]
  );

  return { rawHandle };
}

export async function readInviteTokenFromHandle(
  rawHandle: string | null | undefined
): Promise<string | null> {
  if (!rawHandle) return null;
  const env = getServerEnv();
  const pool = getPrivatePgPool();
  const handleHash = sha256Hex(rawHandle);
  const res = await pool.query(
    `SELECT encrypted_token, encryption_key_version
     FROM private.invite_contexts
     WHERE handle_hash = $1
       AND consumed_at IS NULL
       AND expires_at > now()`,
    [handleHash]
  );
  if (res.rowCount !== 1) return null;
  try {
    return decryptWithKeyRing(
      env.inviteContextKeyRing,
      res.rows[0].encrypted_token as string,
      res.rows[0].encryption_key_version as string,
      `invite_ctx:${handleHash}`
    );
  } catch {
    return null;
  }
}

export async function purgeInviteContextHandle(
  rawHandle: string | null | undefined
): Promise<void> {
  if (!rawHandle) return;
  const pool = getPrivatePgPool();
  await pool.query(
    `DELETE FROM private.invite_contexts WHERE handle_hash = $1`,
    [sha256Hex(rawHandle)]
  );
}

export async function listPendingOwnershipTransfersForUser(userId: string) {
  const pool = getPrivatePgPool();
  const res = await pool.query(
    `SELECT
       otr.id,
       otr.space_id,
       s.name AS space_name,
       otr.from_user_id,
       otr.to_user_id,
       otr.expires_at,
       otr.created_at
     FROM private.owner_transfer_requests otr
     JOIN public.spaces s ON s.id = otr.space_id
     WHERE (otr.from_user_id = $1 OR otr.to_user_id = $1)
       AND otr.accepted_at IS NULL
       AND otr.revoked_at IS NULL
       AND otr.expires_at > now()
       AND s.deleted_at IS NULL
     ORDER BY otr.created_at DESC`,
    [userId]
  );
  return res.rows.map((r) => ({
    id: r.id as string,
    space_id: r.space_id as string,
    space_name: r.space_name as string,
    from_user_id: r.from_user_id as string,
    to_user_id: r.to_user_id as string,
    expires_at: new Date(r.expires_at as Date).toISOString(),
    created_at: new Date(r.created_at as Date).toISOString(),
  }));
}
