import "server-only";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { AppError } from "@/server/http/api-response";
/** Anti-spam burst gate is separate from the owner's optional daily usage budget. */
export async function requireAiAdmission(userId: string) {
  const result = await getPrivatePgPool().query(
    "SELECT * FROM private.consume_rate_limit($1,20,60)",
    [`ai_admission:${userId}`],
  );
  if (!result.rows[0]?.allowed)
    throw new AppError({
      code: "AI_REQUEST_RATE_LIMITED",
      message: "Bạn gửi quá nhiều tin liên tiếp. Vui lòng chờ một chút.",
      status: 429,
      retryAfterSeconds: Math.max(
        1,
        Number(result.rows[0]?.retry_after_seconds) || 60,
      ),
    });
}
