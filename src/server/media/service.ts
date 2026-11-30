import "server-only";
import crypto from "node:crypto";
import { getServerEnv } from "@/server/env";
import { getPrivatePgPool } from "@/server/db/private-pg";
import {
  createPrivilegedSupabaseClient,
  createUserSupabaseClient,
} from "@/server/db/supabase";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import {
  processUploadedImage,
  SERVER_UPLOAD_MAX_BYTES,
} from "@/server/media/processor";
import { AppError } from "@/server/http/api-response";

const SPACE_STORAGE_QUOTA_BYTES = 200 * 1024 * 1024; // 200 MiB
const USER_PENDING_RESERVATION_BYTES = 20 * 1024 * 1024; // 20 MiB

export async function uploadAndProcessSpaceAttachment(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  purpose: "expense_memory" | "space_cover";
  rawBytes: Buffer;
  declaredMime: string;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  if (space.status !== "active") {
    throw new AppError({
      code: "SPACE_ARCHIVED_READ_ONLY",
      message: "Space đang lưu trữ, không thể tải ảnh mới.",
      status: 403,
    });
  }

  if (params.purpose === "space_cover" && space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu space mới có thể đổi ảnh bìa.",
      status: 403,
    });
  }

  if (space.role === "viewer") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Thành viên quyền Xem không thể tải ảnh lên.",
      status: 403,
    });
  }

  if (params.rawBytes.byteLength > SERVER_UPLOAD_MAX_BYTES) {
    throw new AppError({
      code: "MEDIA_FILE_TOO_LARGE",
      message: "Ảnh tải lên vượt giới hạn 3 MiB. Vui lòng chọn ảnh nhỏ hơn.",
      status: 413,
    });
  }

  const pool = getPrivatePgPool();
  const env = getServerEnv();

  // Rate limit: 20 uploads / hour / user
  const rl = await pool.query(
    `SELECT * FROM private.consume_rate_limit($1, 20, 3600)`,
    [`media_upload:user:${params.userId}`]
  );
  if (!rl.rows[0]?.allowed) {
    throw new AppError({
      code: "RATE_LIMITED",
      message: "Bạn đã đạt giới hạn 20 lần tải ảnh mỗi giờ.",
      status: 429,
      retryAfterSeconds: rl.rows[0]?.retry_after_seconds ?? 300,
    });
  }

  // Enforce 200 MiB space quota + 20 MiB pending reservation per user/space
  const quotaRes = await pool.query(
    `SELECT
       COALESCE(SUM(CASE WHEN state = 'ready' THEN byte_size ELSE reserved_bytes END), 0)::bigint AS space_bytes,
       COALESCE(SUM(CASE WHEN state IN ('pending','processing') AND uploader_id = $2 THEN reserved_bytes ELSE 0 END), 0)::bigint AS user_pending_bytes
     FROM public.attachments
     WHERE space_id = $1 AND deleted_at IS NULL AND state <> 'deleted'`,
    [params.spaceId, params.userId]
  );

  const spaceBytes = Number(quotaRes.rows[0]?.space_bytes ?? 0);
  const userPendingBytes = Number(quotaRes.rows[0]?.user_pending_bytes ?? 0);

  if (spaceBytes + params.rawBytes.byteLength > SPACE_STORAGE_QUOTA_BYTES) {
    throw new AppError({
      code: "MEDIA_QUOTA_EXCEEDED",
      message: "Space đã đạt giới hạn dung lượng ảnh 200 MiB.",
      status: 409,
    });
  }
  if (
    userPendingBytes + params.rawBytes.byteLength >
    USER_PENDING_RESERVATION_BYTES
  ) {
    throw new AppError({
      code: "MEDIA_PENDING_LIMIT",
      message: "Đang có quá nhiều ảnh chờ xử lý. Vui lòng thử lại sau ít phút.",
      status: 429,
    });
  }

  const attachmentId = crypto.randomUUID();
  const objectKey = `${params.spaceId}/${attachmentId}/image.webp`;
  const thumbKey = `${params.spaceId}/${attachmentId}/thumb.webp`;

  await pool.query(
    `INSERT INTO public.attachments (
       id, space_id, purpose, uploader_id, reserved_bytes, state, expires_at
     ) VALUES ($1, $2, $3, $4, $5, 'processing', now() + interval '24 hours')`,
    [
      attachmentId,
      params.spaceId,
      params.purpose,
      params.userId,
      params.rawBytes.byteLength,
    ]
  );

  try {
    const processed = await processUploadedImage(params.rawBytes, {
      declaredMime: params.declaredMime,
    });

    const storageAdmin = createPrivilegedSupabaseClient();
    const [upMain, upThumb] = await Promise.all([
      storageAdmin.storage
        .from(env.storage.imagesBucket)
        .upload(objectKey, processed.imageBytes, {
          contentType: "image/webp",
          upsert: true,
        }),
      storageAdmin.storage
        .from(env.storage.imagesBucket)
        .upload(thumbKey, processed.thumbBytes, {
          contentType: "image/webp",
          upsert: true,
        }),
    ]);

    if (upMain.error || upThumb.error) {
      throw new Error("MEDIA_STORAGE_WRITE_FAILED");
    }

    const totalStoredBytes =
      processed.imageBytes.byteLength + processed.thumbBytes.byteLength;

    await pool.query(
      `UPDATE public.attachments
         SET object_key = $2,
             thumb_key = $3,
             mime_type = 'image/webp',
             byte_size = $4,
             reserved_bytes = 0,
             width = $5,
             height = $6,
             sha256_hex = $7,
             state = 'ready'
       WHERE id = $1`,
      [
        attachmentId,
        objectKey,
        thumbKey,
        totalStoredBytes,
        processed.width,
        processed.height,
        processed.sha256Hex,
      ]
    );

    return {
      id: attachmentId,
      space_id: params.spaceId,
      purpose: params.purpose,
      mime_type: "image/webp",
      width: processed.width,
      height: processed.height,
      byte_size: totalStoredBytes,
      state: "ready" as const,
      content_url: `/api/v1/spaces/${params.spaceId}/attachments/${attachmentId}/content`,
      thumbnail_url: `/api/v1/spaces/${params.spaceId}/attachments/${attachmentId}/thumbnail`,
    };
  } catch (err) {
    await pool.query(
      `UPDATE public.attachments
         SET state = 'failed', reserved_bytes = 0, deleted_at = now()
       WHERE id = $1`,
      [attachmentId]
    );
    throw err;
  }
}

export async function readAuthorizedAttachmentBytes(params: {
  accessToken: string;
  spaceId: string;
  attachmentId: string;
  variant: "content" | "thumbnail";
}): Promise<{ bytes: ArrayBuffer; mimeType: string }> {
  // Step 1: Authorize strictly via user-JWT RLS matching BOTH space_id and id!
  const userClient = createUserSupabaseClient(params.accessToken);
  const { data: att, error } = await userClient
    .from("attachments")
    .select("id, space_id, object_key, thumb_key, mime_type, state")
    .eq("space_id", params.spaceId)
    .eq("id", params.attachmentId)
    .eq("state", "ready")
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !att) {
    throw new AppError({
      code: "NOT_FOUND",
      message: "Không tìm thấy ảnh hoặc bạn không có quyền xem.",
      status: 404,
    });
  }

  const key =
    params.variant === "thumbnail"
      ? (att.thumb_key as string | null)
      : (att.object_key as string | null);

  if (!key) {
    throw new AppError({
      code: "NOT_FOUND",
      message: "Tệp ảnh không khả dụng.",
      status: 404,
    });
  }

  // Step 2: Fetch bytes server-side via privileged Storage client — NEVER return a signed URL!
  const env = getServerEnv();
  const storageAdmin = createPrivilegedSupabaseClient();
  const { data: blob, error: dlErr } = await storageAdmin.storage
    .from(env.storage.imagesBucket)
    .download(key);

  if (dlErr || !blob) {
    throw new AppError({
      code: "NOT_FOUND",
      message: "Không thể tải nội dung ảnh.",
      status: 404,
    });
  }

  return {
    bytes: await blob.arrayBuffer(),
    mimeType: (att.mime_type as string | null) ?? "image/webp",
  };
}

export async function deleteAuthorizedAttachment(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  attachmentId: string;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  const userClient = createUserSupabaseClient(params.accessToken);
  const { data: att, error } = await userClient
    .from("attachments")
    .select("id, uploader_id, expense_id, object_key, thumb_key")
    .eq("space_id", params.spaceId)
    .eq("id", params.attachmentId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !att) {
    throw new AppError({
      code: "NOT_FOUND",
      message: "Không tìm thấy ảnh cần xóa.",
      status: 404,
    });
  }

  if (space.role !== "owner" && att.uploader_id !== params.userId) {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Bạn không có quyền xóa ảnh này.",
      status: 403,
    });
  }

  const pool = getPrivatePgPool();
  await pool.query(
    `UPDATE public.expenses SET attachment_id = NULL WHERE space_id = $1 AND attachment_id = $2`,
    [params.spaceId, params.attachmentId]
  );
  await pool.query(
    `UPDATE public.spaces SET cover_attachment_id = NULL WHERE id = $1 AND cover_attachment_id = $2`,
    [params.spaceId, params.attachmentId]
  );
  await pool.query(
    `UPDATE public.attachments SET state = 'deleted', deleted_at = now() WHERE id = $1 AND space_id = $2`,
    [params.attachmentId, params.spaceId]
  );

  const env = getServerEnv();
  const keysToRemove = [att.object_key, att.thumb_key].filter(
    (k): k is string => typeof k === "string" && k.length > 0
  );
  if (keysToRemove.length > 0) {
    const storageAdmin = createPrivilegedSupabaseClient();
    await storageAdmin.storage
      .from(env.storage.imagesBucket)
      .remove(keysToRemove)
      .catch(() => undefined);
  }

  return { id: params.attachmentId, deleted: true };
}
