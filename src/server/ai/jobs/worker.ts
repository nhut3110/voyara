import "server-only";
import { getAiJobKeyRing } from "./keyring";
import { decodeJwt, type JWTPayload } from "jose";
import { randomUUID } from "node:crypto";
import {
  getPrivatePgPool,
  withPrivateTransaction,
} from "@/server/db/private-pg";
import { decryptWithKeyRing } from "@/server/security/crypto";
import { runBoundedAiChatTurn } from "@/server/ai/assistant";
import { AppError } from "@/server/http/api-response";

type Event = Record<string, unknown>;
export async function appendEvents(
  job: { id: string; space_id: string; user_id: string; claims?: JWTPayload },
  events: Event[],
  owner?: string,
) {
  if (!events.length) return;
  await withPrivateTransaction(async (client) => {
    const allowed = await client.query(
      "SELECT id FROM private.ai_jobs WHERE id=$1 AND ($2::text IS NULL OR (lease_owner=$2 AND status='running')) FOR UPDATE",
      [job.id, owner ?? null],
    );
    if (!allowed.rowCount) throw new Error("AI_JOB_LEASE_LOST");
    const allocated = await client.query(
      "UPDATE private.ai_jobs SET next_sequence=next_sequence+$2 WHERE id=$1 RETURNING next_sequence",
      [job.id, events.length],
    );
    const end = Number(allocated.rows[0].next_sequence);
    const entries = events.map((event, index) => ({
      sequence: end - events.length + index + 1,
      event,
    }));
    await client.query(
      "INSERT INTO private.ai_job_events(job_id,sequence,event) SELECT $1, x.sequence,x.event FROM jsonb_to_recordset($2::jsonb) AS x(sequence integer,event jsonb)",
      [job.id, JSON.stringify(entries)],
    );
    const exists = await client.query(
      "SELECT to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL AS ready",
    );
    if (!exists.rows[0].ready) return;
    let broadcastAllowed = false;
    if (
      job.claims?.sub === job.user_id &&
      typeof job.claims.session_id === "string" &&
      Number(job.claims.exp) * 1000 > Date.now()
    ) {
      await client.query("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify(job.claims),
      ]);
      const allowed = await client.query(
        "SELECT private.realtime_topic_allowed($1) AS allowed",
        [`voyara:${job.space_id}:${job.claims.session_id}`],
      );
      broadcastAllowed = allowed.rows[0].allowed === true;
    }
    const payloads = broadcastAllowed
      ? entries.map((entry) => ({ job_id: job.id, ...entry }))
      : [
          {
            job_id: job.id,
            sequence: end,
            event: { type: "snapshot_required" },
          },
        ];
    await client.query(
      "SELECT realtime.send(x,'ai-job',$2,true) FROM jsonb_array_elements($1::jsonb) AS x",
      [JSON.stringify(payloads), `voyara-ai:${job.space_id}:${job.user_id}`],
    );
  });
}
export async function recoverExpiredJobs() {
  const pool = getPrivatePgPool();
  const jobs = await withPrivateTransaction(async (client) => {
    const expired = await client.query(
      "SELECT * FROM private.ai_jobs WHERE (status='running' AND lease_expires_at<now()) OR (status='queued' AND expires_at<now()) FOR UPDATE SKIP LOCKED",
    );
    for (const job of expired.rows) {
      if (job.quota_reserved && job.usage_day) {
        const date = job.usage_day;
        const day = date instanceof Date ? `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}` : String(date).slice(0,10);
        await client.query("SELECT bucket_key FROM private.ai_usage_buckets WHERE bucket_key=ANY($1::text[]) ORDER BY bucket_key FOR UPDATE", [[`sp:${job.space_id}:${day}`, `us:${job.user_id}:${job.space_id}:${day}`]]);
        await client.query(
          "UPDATE private.ai_usage_buckets SET in_flight_turns=GREATEST(0,in_flight_turns-1),tokens_reserved=GREATEST(0,tokens_reserved-$2),tokens_used=tokens_used+$2 WHERE bucket_key=ANY($1::text[])",
          [
            [
              `us:${job.user_id}:${job.space_id}:${day}`,
              `sp:${job.space_id}:${day}`,
            ],
            Number(job.pending_tokens ?? 4000),
          ],
        );
      }
      await client.query(
        "UPDATE private.ai_jobs SET status='interrupted',quota_reserved=false,pending_tokens=0,sealed_payload=NULL,key_version=NULL,finished_at=now() WHERE id=$1",
        [job.id],
      );
    }
    return expired.rows;
  });
  for (const job of jobs) {
    try {
      const payload = JSON.parse(
        decryptWithKeyRing(
          getAiJobKeyRing(),
          job.sealed_payload,
          job.key_version,
          `ai-job:${job.id}:${job.user_id}:${job.space_id}`,
        ),
      );
      job.claims = decodeJwt(payload.accessToken);
    } catch {
      /* No valid credential means no socket delivery; authenticated snapshot still works. */
    }
    await appendEvents(job, [
      {
        type: "error",
        code: "AI_JOB_INTERRUPTED",
        message:
          "Worker bị gián đoạn. Các bước đã lưu vẫn còn; kiểm tra sổ chi tiêu trước khi gửi lại.",
      },
    ]);
  }
  await withPrivateTransaction(async (client) => {
    const stranded = await client.query(
      "SELECT id,user_id,space_id,usage_day,pending_tokens FROM private.ai_jobs WHERE quota_reserved=true AND status IN('completed','failed','interrupted') FOR UPDATE SKIP LOCKED",
    );
    for (const job of stranded.rows) {
      if (job.usage_day) {
        const date = job.usage_day;
        const day = date instanceof Date ? `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}` : String(date).slice(0,10);
        await client.query("SELECT bucket_key FROM private.ai_usage_buckets WHERE bucket_key=ANY($1::text[]) ORDER BY bucket_key FOR UPDATE", [[`sp:${job.space_id}:${day}`, `us:${job.user_id}:${job.space_id}:${day}`]]);
        await client.query(
          "UPDATE private.ai_usage_buckets SET in_flight_turns=GREATEST(0,in_flight_turns-1),tokens_reserved=GREATEST(0,tokens_reserved-$2),tokens_used=tokens_used+$2 WHERE bucket_key=ANY($1::text[])",
          [
            [
              `us:${job.user_id}:${job.space_id}:${day}`,
              `sp:${job.space_id}:${day}`,
            ],
            Number(job.pending_tokens ?? 4000),
          ],
        );
      }
      await client.query(
        "UPDATE private.ai_jobs SET quota_reserved=false,pending_tokens=0 WHERE id=$1",
        [job.id],
      );
    }
  });
  await pool.query(
    "DELETE FROM private.ai_jobs WHERE finished_at<now()-interval '24 hours'",
  );
  await pool.query(
    "DELETE FROM private.ai_worker_health WHERE heartbeat_at<now()-interval '1 day'",
  );
}
export async function startAiWorker() {
  const pool = getPrivatePgPool(),
    owner = `worker-${randomUUID()}`;
  let stopping = false,
    wake: (() => void) | undefined;
  const listener = await pool.connect();
  listener.on("notification", () => wake?.());
  listener.on("error", () => wake?.());
  await listener.query("LISTEN voyara_ai_jobs");
  const heartbeat = async () => {
    await pool.query(
      "INSERT INTO private.ai_worker_health(id,heartbeat_at) VALUES($1,now()) ON CONFLICT(id) DO UPDATE SET heartbeat_at=now()",
      [owner],
    );
  };
  await heartbeat();
  const health = setInterval(() => {
    void heartbeat().catch(() => undefined);
  }, 15000);
  const stop = () => {
    stopping = true;
    wake?.();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  console.log(
    "Voyara AI worker ready (durable Supabase queue + private WebSocket events).",
  );
  try {
    while (!stopping) {
      await recoverExpiredJobs();
      const job = await withPrivateTransaction(async (client) => {
        const found = await client.query(
          "SELECT * FROM private.ai_jobs WHERE status='queued' AND expires_at>now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1",
        );
        if (!found.rowCount) return null;
        await client.query(
          "UPDATE private.ai_jobs SET status='running',lease_owner=$2,lease_expires_at=now()+interval '60 seconds' WHERE id=$1",
          [found.rows[0].id, owner],
        );
        return found.rows[0];
      });
      if (!job) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            wake = undefined;
            resolve();
          }, 5000);
          wake = () => {
            clearTimeout(timer);
            wake = undefined;
            resolve();
          };
        });
        continue;
      }
      await executeClaimedAiJob(job, owner);
    }
  } finally {
    clearInterval(health);
    await pool
      .query("DELETE FROM private.ai_worker_health WHERE id=$1", [owner])
      .catch(() => undefined);
    listener.release();
    await pool.end();
  }
}

export async function processQueuedAiJob(jobId?: string) {
  const owner = `queue-${randomUUID()}`;
  const job = await withPrivateTransaction(async (client) => {
    const found = await client.query(
      "SELECT * FROM private.ai_jobs WHERE status='queued' AND expires_at>now() AND ($1::uuid IS NULL OR id=$1) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1",
      [jobId ?? null],
    );
    if (!found.rowCount) return null;
    await client.query(
      "UPDATE private.ai_jobs SET status='running',lease_owner=$2,lease_expires_at=now()+interval '60 seconds' WHERE id=$1",
      [found.rows[0].id, owner],
    );
    return found.rows[0];
  });
  if (!job) return false;
  await executeClaimedAiJob(job, owner);
  return true;
}

async function executeClaimedAiJob(job: { id: string; space_id: string; user_id: string; conversation_id: string; sealed_payload: string; key_version: string; claims?: JWTPayload }, owner: string) {
  const pool = getPrivatePgPool();
      let buffer: Event[] = [],
        chain: Promise<void> = Promise.resolve(),
        leaseLost = false,
        flushing = false;
      const assertLease = async () => {
        if (leaseLost) throw new Error("AI_JOB_LEASE_LOST");
        const current = await pool.query(
          "SELECT 1 FROM private.ai_jobs WHERE id=$1 AND lease_owner=$2 AND status='running' AND lease_expires_at>now() AND NOT EXISTS (SELECT 1 FROM private.admin_user_bans b WHERE b.user_id=private.ai_jobs.user_id)",
          [job.id, owner],
        );
        if (!current.rowCount) throw new Error("AI_JOB_LEASE_LOST");
      };
      const flush = (force = false): Promise<void> => {
        if (flushing) return force ? chain.then(() => flush(true)) : chain;
        if (!buffer.length) return chain;
        const next = buffer;
        buffer = [];
        flushing = true;
        chain = appendEvents(job, next, owner).finally(() => {
          flushing = false;
        });
        return force ? chain.then(() => flush(true)) : chain;
      };
      const send = (event: Event) => {
        if (event.type === "reasoning_delta")
          event = { type: "status", status: "thinking" };
        const previous = buffer[buffer.length - 1];
        if (
          (event.type === "text_delta" || event.type === "reasoning_delta") &&
          previous?.type === event.type
        )
          previous.text =
            String(previous.text ?? "") + String(event.text ?? "");
        else buffer.push(event);
      };
      const timer = setInterval(() => {
        void flush().catch(() => {
          leaseLost = true;
        });
      }, 150);
      const renew = setInterval(() => {
        void pool
          .query(
            "UPDATE private.ai_jobs SET lease_expires_at=now()+interval '60 seconds' WHERE id=$1 AND lease_owner=$2 AND status='running'",
            [job.id, owner],
          )
          .then((r) => {
            if (!r.rowCount) leaseLost = true;
          })
          .catch(() => {
            leaseLost = true;
          });
      }, 15000);
      let terminal: Event,
        status = "completed";
      try {
        await assertLease();
        const payload = JSON.parse(
          decryptWithKeyRing(
            getAiJobKeyRing(),
            job.sealed_payload,
            job.key_version,
            `ai-job:${job.id}:${job.user_id}:${job.space_id}`,
          ),
        ) as Parameters<typeof runBoundedAiChatTurn>[0];
        if (
          payload.userId !== job.user_id ||
          payload.spaceId !== job.space_id ||
          payload.conversationId !== job.conversation_id
        )
          throw new Error("AI_JOB_CONTEXT_MISMATCH");
        job.claims = decodeJwt(payload.accessToken);
        send({ type: "status", status: "thinking" });
        const result = await runBoundedAiChatTurn({
          ...payload,
          jobId: job.id,
          workerLeaseOwner: owner,
          assertLease,
          onEvent: send,
        });
        terminal = { type: "done", result };
      } catch (error) {
        status = "failed";
        terminal = {
          type: "error",
          code: error instanceof AppError ? error.code : "AI_JOB_FAILED",
          safe_to_retry: error instanceof AppError && error.extra?.safe_to_retry === true,
          message:
            error instanceof AppError
              ? error.message
              : "Không hoàn tất yêu cầu AI. Những bước đã lưu vẫn được giữ nguyên.",
        };
      } finally {
        clearInterval(timer);
        clearInterval(renew);
      }
      try {
        await flush(true);
        await appendEvents(job, [terminal], owner);
        await pool.query(
          "UPDATE private.ai_jobs SET status=$3,sealed_payload=NULL,key_version=NULL,finished_at=now(),lease_expires_at=NULL WHERE id=$1 AND lease_owner=$2 AND status='running'",
          [job.id, owner, status],
        );
      } catch {
        console.error(
          "AI worker could not finalize a job; lease recovery will mark it interrupted safely.",
        );
      }
}
