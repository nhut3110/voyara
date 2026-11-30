import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { startOwnerGoogleSheetsOAuth } from "@/server/integrations/google-sheets/service";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

const authSchema = z.object({
  intent: z.enum(["connect", "reauth"]).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      requireRecentReauth: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 4096);
    const body = authSchema.parse(parsed ?? {});
    const out = await startOwnerGoogleSheetsOAuth({
      accessToken: session.accessToken,
      userId: session.userId,
      sessionHash: session.sessionHash,
      spaceId,
      intent: body.intent,
    });
    return jsonSuccess(out);
  } catch (err) {
    return jsonError(err);
  }
}
