import { assertAiInputPreflight } from "../content-guard";
import "server-only";
import { getAiJobKeyRing } from "./keyring";
import { randomUUID } from "node:crypto";
import { decodeJwt } from "jose";
import {
  getPrivatePgPool,
  withPrivateTransaction,
} from "@/server/db/private-pg";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { resolveSpaceAiStatus } from "@/server/ai/settings";
import { encryptWithKeyRing, sha256Hex } from "@/server/security/crypto";
import { AppError } from "@/server/http/api-response";
import { checkCloudflareAiWorker, wakeCloudflareAiJob } from "./cloudflare-dispatch";
export type JobActor = { accessToken: string; userId: string; spaceId: string };
export async function enqueueAiJob(
  params: JobActor & {
    conversationId: string;
    idempotencyKey: string;
    rawPayloadForHash: string;
    userMessage: string;
    selectedAttachmentIds?: string[];
  },
) {
  await getAuthorizedSpaceDetail(params);
  const pool = getPrivatePgPool();
  const conversation = await pool.query(
    "SELECT id FROM public.ai_conversations WHERE id=$1 AND space_id=$2 AND user_id=$3 AND deleted_at IS NULL AND expires_at>now()",
    [params.conversationId, params.spaceId, params.userId],
  );
  if (!conversation.rowCount)
    throw new AppError({
      code: "NOT_FOUND",
      message: "Không tìm thấy hội thoại.",
      status: 404,
    });
  const status = await resolveSpaceAiStatus(params);
  if (!status.available || !status.userHasConsent)
    throw new AppError({
      code: status.available ? "AI_CONSENT_REQUIRED" : "AI_UNAVAILABLE",
      message: "Kiểm tra cấu hình và quyền dùng AI trước khi gửi.",
      status: 403,
    });
  assertAiInputPreflight(params.userMessage);
  try { await checkCloudflareAiWorker(); }
  catch { throw new AppError({code:"AI_WORKER_UNAVAILABLE",message:"Trợ lý tạm thời chưa kết nối được. Vui lòng thử lại.",status:503}); }
  const hash = sha256Hex(params.rawPayloadForHash);
  const result = await withPrivateTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      `ai-job:${params.userId}`,
    ]);
    const old = await client.query(
      "SELECT id,payload_hash,status,conversation_id FROM private.ai_jobs WHERE user_id=$1 AND space_id=$2 AND idempotency_key=$3",
      [params.userId, params.spaceId, params.idempotencyKey],
    );
    if (old.rowCount) {
      if (
        old.rows[0].payload_hash !== hash ||
        old.rows[0].conversation_id !== params.conversationId
      )
        throw new AppError({
          code: "IDEMPOTENCY_PAYLOAD_MISMATCH",
          message: "Yêu cầu đã thay đổi.",
          status: 409,
        });
      return { job_id: old.rows[0].id, status: old.rows[0].status };
    }
    const health = await client.query(
      "SELECT 1 FROM private.ai_worker_health WHERE heartbeat_at>now()-interval '60 seconds' LIMIT 1",
    );
    if (!health.rowCount)
      throw new AppError({
        code: "AI_WORKER_UNAVAILABLE",
        message:
          "AI worker chưa hoạt động. Yêu cầu chưa được gửi; vui lòng thử lại sau.",
        status: 503,
      });
    const active = await client.query(
      "SELECT id FROM private.ai_jobs WHERE user_id=$1 AND status IN('queued','running')",
      [params.userId],
    );
    if (active.rowCount)
      throw new AppError({
        code: "AI_CONCURRENCY_LIMIT",
        message: "Một yêu cầu AI khác đang chạy. Mở lại hội thoại để theo dõi.",
        status: 409,
      });
    const claims = decodeJwt(params.accessToken);
    if (!claims.exp || claims.exp * 1000 < Date.now() + 60000)
      throw new AppError({
        code: "UNAUTHORIZED",
        message: "Phiên cần được làm mới.",
        status: 401,
      });
    const id = randomUUID();
    const sealed = encryptWithKeyRing(
      getAiJobKeyRing(),
      JSON.stringify(params),
      `ai-job:${id}:${params.userId}:${params.spaceId}`,
    );
    await client.query(
      "INSERT INTO private.ai_jobs(id,space_id,user_id,conversation_id,idempotency_key,payload_hash,sealed_payload,key_version) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        id,
        params.spaceId,
        params.userId,
        params.conversationId,
        params.idempotencyKey,
        hash,
        sealed.ciphertext,
        sealed.keyVersion,
      ],
    );
    await client.query("SELECT pg_notify('voyara_ai_jobs',$1)", [id]);
    return { job_id: id, status: "queued" };
  });
  if (result.status === "queued") {
    // The durable row is already committed. A failed wake is recovered by the
    // minute queue sweep; do not report a failed financial request and replay it.
    try { await wakeCloudflareAiJob(result.job_id); }
    catch { console.warn("VOYARA_AI_QUEUE_WAKE_DEFERRED"); }
  }
  return result;
}
export async function readActorAiJob(
  params: JobActor & { jobId: string; after: number },
) {
  await getAuthorizedSpaceDetail(params);
  const pool = getPrivatePgPool();
  const job = await pool.query(
    "SELECT id,status,next_sequence,conversation_id FROM private.ai_jobs WHERE id=$1 AND space_id=$2 AND user_id=$3",
    [params.jobId, params.spaceId, params.userId],
  );
  if (!job.rowCount)
    throw new AppError({
      code: "NOT_FOUND",
      message: "Không tìm thấy yêu cầu AI.",
      status: 404,
    });
  const events = await pool.query(
    "SELECT sequence,CASE WHEN event->>'type'='reasoning_delta' THEN jsonb_build_object('type','status','status','thinking') ELSE event END AS event FROM private.ai_job_events WHERE job_id=$1 AND sequence>$2 ORDER BY sequence LIMIT 256",
    [params.jobId, params.after],
  );
  return {
    ...job.rows[0],
    events: events.rows,
    topic: `voyara-ai:${params.spaceId}:${params.userId}`,
  };
}
