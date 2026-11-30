import { NextResponse, type NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { readAuthorizedAttachmentBytes } from "@/server/media/service";
import { createRequestId, jsonError } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; attachmentId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId, attachmentId } = await context.params;
    const { bytes, mimeType } = await readAuthorizedAttachmentBytes({
      accessToken: session.accessToken,
      spaceId,
      attachmentId,
      variant: "thumbnail",
    });

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
