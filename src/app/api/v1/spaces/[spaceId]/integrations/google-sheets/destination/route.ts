import type { NextRequest } from "next/server";
import { scheduleSheetsSync } from "@/server/integrations/google-sheets/schedule";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { setOwnerGoogleSheetsDestination } from "@/server/integrations/google-sheets/service";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

const destSchema = z.object({
  mode: z.enum(["create_new", "select_existing"]),
  spreadsheet_id: z.string().max(160).nullish(),
  spreadsheet_title: z.string().max(180).nullish(),
});

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      requireRecentReauth: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 8192);
    const body = destSchema.parse(parsed);
    const updated = await setOwnerGoogleSheetsDestination({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      mode: body.mode,
      spreadsheetId: body.spreadsheet_id ?? null,
      spreadsheetTitle: body.spreadsheet_title ?? null,
    });
    scheduleSheetsSync();
    return jsonSuccess(updated);
  } catch (err) {
    return jsonError(err);
  }
}

export const maxDuration = 60;
