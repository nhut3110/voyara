import "server-only";
import type pg from "pg";
import { withPrivateTransaction } from "@/server/db/private-pg";
import { AppError } from "@/server/http/api-response";

export type AiQuotaPolicy = { enabled: boolean; dailyTurns: number | null; dailyTokens: number | null };
export type BudgetActor = { userId: string; spaceId: string; day: string; source?: "platform_default" | "space_custom"; jobId?: string; leaseOwner?: string };
export function providerTokenReservation(input: unknown, maxOutput: number, remaining: number | null) {
  // A conservative UTF-8 byte bound avoids assuming that a custom model uses OpenAI's tokenizer.
  const inputBound = Buffer.byteLength(JSON.stringify(input), "utf8");
  const output = remaining === null ? maxOutput : Math.min(maxOutput, remaining - inputBound);
  if (output < 1) throw new AppError({ code: "AI_TOKEN_QUOTA_EXCEEDED", message: "Không còn đủ hạn mức token để gửi ngữ cảnh này. Chủ sở hữu có thể tăng hoặc tắt giới hạn.", status: 429 });
  return { maxOutput: output, reserved: inputBound + output };
}

export async function beginAiUsageBudget(actor: BudgetActor, policy: AiQuotaPolicy, concurrency: { user: number; space: number }) {
  const keys = [`sp:${actor.spaceId}:${actor.day}`, `us:${actor.userId}:${actor.spaceId}:${actor.day}`];
  let pending = 0;
  const lockJob = async (client: pg.PoolClient) => {
    if (!actor.jobId) return null;
    const job = await client.query("SELECT pending_tokens,quota_reserved FROM private.ai_jobs WHERE id=$1 AND lease_owner=$2 AND status='running' FOR UPDATE", [actor.jobId, actor.leaseOwner]);
    if (!job.rowCount) throw new Error("AI_JOB_LEASE_LOST");
    return job.rows[0];
  };
  await withPrivateTransaction(async (client) => {
    await lockJob(client);
    for (const [index, key] of keys.entries()) {
      await client.query(`INSERT INTO private.ai_usage_buckets(bucket_key,source,scope,space_id,user_id,usage_day)
        VALUES($1,$6,$2,$3,$4,$5::date) ON CONFLICT(bucket_key) DO NOTHING`, [key, index ? "user_space" : "space", actor.spaceId, actor.userId, actor.day, actor.source ?? "space_custom"]);
      const result = await client.query("SELECT in_flight_turns,turns_used FROM private.ai_usage_buckets WHERE bucket_key=$1 FOR UPDATE", [key]);
      if (Number(result.rows[0].in_flight_turns) >= (index ? concurrency.user : concurrency.space)) throw new AppError({ code: "AI_CONCURRENCY_LIMIT", message: "Một yêu cầu AI khác đang chạy. Vui lòng đợi hoàn tất.", status: 429 });
      if (!index && policy.enabled && policy.dailyTurns !== null && Number(result.rows[0].turns_used) >= policy.dailyTurns) throw new AppError({ code: "AI_DAILY_QUOTA_EXCEEDED", message: "Chuyến đi đã đạt giới hạn lượt AI hôm nay.", status: 429 });
      await client.query("UPDATE private.ai_usage_buckets SET in_flight_turns=in_flight_turns+1,turns_used=turns_used+1,updated_at=now() WHERE bucket_key=$1", [key]);
    }
    if (actor.jobId) await client.query("UPDATE private.ai_jobs SET quota_reserved=true,usage_day=$2::date,pending_tokens=0 WHERE id=$1", [actor.jobId, actor.day]);
  });
  return {
    async reserve(input: unknown, maxOutput: number) {
      return withPrivateTransaction(async (client) => {
        await lockJob(client);
        const rows = await client.query("SELECT tokens_used,tokens_reserved FROM private.ai_usage_buckets WHERE bucket_key=ANY($1::text[]) ORDER BY bucket_key FOR UPDATE", [keys]);
        const space = rows.rows[0];
        const remaining = policy.enabled && policy.dailyTokens !== null ? policy.dailyTokens - Number(space.tokens_used) - Number(space.tokens_reserved) : null;
        const reservation = providerTokenReservation(input, maxOutput, remaining);
        await client.query("UPDATE private.ai_usage_buckets SET tokens_reserved=tokens_reserved+$2,updated_at=now() WHERE bucket_key=ANY($1::text[])", [keys, reservation.reserved]);
        if (actor.jobId) await client.query("UPDATE private.ai_jobs SET pending_tokens=$2 WHERE id=$1", [actor.jobId, reservation.reserved]);
        pending = reservation.reserved;
        return reservation;
      });
    },
    async settle(observed: number | null) {
      if (!pending) return;
      await withPrivateTransaction(async (client) => {
        const job = await lockJob(client);
        const reserved = job ? Number(job.pending_tokens) : pending;
        if (!reserved) return;
        const charge = observed !== null && Number.isSafeInteger(observed) && observed >= 0 ? observed : reserved;
        await client.query("SELECT bucket_key FROM private.ai_usage_buckets WHERE bucket_key=ANY($1::text[]) ORDER BY bucket_key FOR UPDATE", [keys]);
        await client.query("UPDATE private.ai_usage_buckets SET tokens_reserved=GREATEST(0,tokens_reserved-$2),tokens_used=tokens_used+$3,updated_at=now() WHERE bucket_key=ANY($1::text[])", [keys, reserved, charge]);
        if (actor.jobId) await client.query("UPDATE private.ai_jobs SET pending_tokens=0 WHERE id=$1", [actor.jobId]);
      });
      pending = 0;
    },
    async finish() {
      await withPrivateTransaction(async (client) => {
        const job = await lockJob(client);
        if (job && !job.quota_reserved) return;
        const reserved = job ? Number(job.pending_tokens) : pending;
        await client.query("SELECT bucket_key FROM private.ai_usage_buckets WHERE bucket_key=ANY($1::text[]) ORDER BY bucket_key FOR UPDATE", [keys]);
        await client.query("UPDATE private.ai_usage_buckets SET in_flight_turns=GREATEST(0,in_flight_turns-1),tokens_reserved=GREATEST(0,tokens_reserved-$2),tokens_used=tokens_used+$2,updated_at=now() WHERE bucket_key=ANY($1::text[])", [keys, reserved]);
        if (actor.jobId) await client.query("UPDATE private.ai_jobs SET quota_reserved=false,pending_tokens=0 WHERE id=$1", [actor.jobId]);
      });
      pending = 0;
    },
  };
}
