import type { NextRequest } from "next/server";
import { requireAdmin } from "@/server/admin/access";
import { getAdminMetrics } from "@/server/admin/metrics";
import {
  createRequestId,
  jsonError,
  jsonSuccess,
  AppError,
} from "@/server/http/api-response";
import { getPrivatePgPool } from "@/server/db/private-pg";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const id = createRequestId();
  try {
    const s = await requireAdmin(request);
    const limit = await getPrivatePgPool().query(
      "SELECT * FROM private.consume_rate_limit($1,60,60)",
      ["admin_metrics:" + s.userId],
    );
    if (!limit.rows[0]?.allowed)
      throw new AppError({
        code: "RATE_LIMITED",
        message: "Vui lòng chờ trước khi tải lại.",
        status: 429,
      });
    const q = request.nextUrl.searchParams;
    const page = Math.min(
      10000,
      Math.max(1, Math.floor(Number(q.get("page"))) || 1),
    );
    const logPage = Math.min(
      10000,
      Math.max(1, Math.floor(Number(q.get("logPage"))) || 1),
    );
    return jsonSuccess(
      await getAdminMetrics(
        (q.get("search") ?? "").slice(0, 100),
        page,
        logPage,
      ),
      { requestId: id },
    );
  } catch (e) {
    return jsonError(e, id);
  }
}
