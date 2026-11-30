import type { NextRequest } from "next/server";
import { scheduleSheetsSync } from "@/server/integrations/google-sheets/schedule";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { updateOwnerGoogleSheetsSettings } from "@/server/integrations/google-sheets/service";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

const settingsSchema = z.object({
  include_notes: z.boolean(),
  expected_version: z.number().int().min(1),
});

export async function PATCH(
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
    const body = settingsSchema.parse(parsed);
    const updated = await updateOwnerGoogleSheetsSettings({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      includeNotes: body.include_notes,
      expectedVersion: body.expected_version,
    });
    scheduleSheetsSync();
    return jsonSuccess(updated);
  } catch (err) {
    return jsonError(err);
  }
}

export const maxDuration = 60;
