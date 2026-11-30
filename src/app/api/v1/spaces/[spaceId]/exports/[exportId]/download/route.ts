import { NextResponse, type NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { downloadReauthorizedCsvExport } from "@/server/analytics/service";
import { createRequestId, jsonError } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; exportId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId, exportId } = await context.params;

    const { csvBody, filename } = await downloadReauthorizedCsvExport({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      exportId,
    });

    return new NextResponse(csvBody, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
