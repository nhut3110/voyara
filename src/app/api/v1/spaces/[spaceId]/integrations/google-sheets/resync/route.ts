import type { NextRequest } from "next/server";
import { scheduleSheetsSync } from "@/server/integrations/google-sheets/schedule";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { triggerOwnerGoogleSheetsResync } from "@/server/integrations/google-sheets/service";
import { jsonError, jsonSuccess } from "@/server/http/api-response";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId } = await context.params;
    const result = await triggerOwnerGoogleSheetsResync({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
    scheduleSheetsSync();
    return jsonSuccess(result);
  } catch (err) {
    return jsonError(err);
  }
}

export const maxDuration = 60;
