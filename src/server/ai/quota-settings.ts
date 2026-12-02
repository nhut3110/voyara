import "server-only";
import { z } from "zod";
import { withPrivateTransaction } from "@/server/db/private-pg";
import { AppError } from "@/server/http/api-response";
export const aiQuotaSchema = z.object({
  enabled: z.boolean(),
  daily_turn_limit: z.number().int().min(1).max(100000).nullable(),
  daily_tokens: z.number().int().min(1).max(5000000).nullable(),
  expected_version: z.number().int().positive(),
}).strict().refine((value) => !value.enabled || value.daily_turn_limit !== null || value.daily_tokens !== null, { message: "Chọn ít nhất một giới hạn hoặc tắt giới hạn." });
export async function saveAiQuota(userId: string, spaceId: string, input: z.infer<typeof aiQuotaSchema>) {
  return withPrivateTransaction(async (client) => {
    const space = await client.query("SELECT owner_id,status FROM public.spaces WHERE id=$1 AND deleted_at IS NULL FOR UPDATE", [spaceId]);
    if (space.rows[0]?.owner_id !== userId) throw new AppError({ code: "FORBIDDEN", message: "Chỉ chủ sở hữu được sửa hạn mức AI.", status: 403 });
    if (space.rows[0].status !== "active") throw new AppError({ code: "SPACE_ARCHIVED_READ_ONLY", message: "Chuyến đi đã lưu trữ.", status: 409 });
    const current = await client.query("SELECT version FROM public.space_ai_settings WHERE space_id=$1 FOR UPDATE", [spaceId]);
    if (Number(current.rows[0]?.version ?? 1) !== input.expected_version) throw new AppError({ code: "VERSION_CONFLICT", message: "Cài đặt vừa đổi. Tải lại và thử lại.", status: 409 });
    const saved = await client.query(`INSERT INTO public.space_ai_settings(space_id,quota_enabled,quota_daily_turns,quota_daily_tokens)
      VALUES($1,$2,$3,$4) ON CONFLICT(space_id) DO UPDATE SET quota_enabled=$2,quota_daily_turns=$3,quota_daily_tokens=$4,
      version=public.space_ai_settings.version+1,updated_at=now() RETURNING version`, [spaceId,input.enabled,input.daily_turn_limit,input.daily_tokens]);
    return { ...input, version: Number(saved.rows[0].version) };
  });
}
