import { requirePinForAiDrafts } from "@/server/auth/confirmation-pin";
import { scheduleSheetsSync } from "@/server/integrations/google-sheets/schedule";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { commitBatchAiDrafts } from "@/server/ai/batch-commit";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
  requireIdempotencyKey,
} from "@/server/http/api-response";

const batchSchema = z.object({
  items: z
    .array(
      z.object({
        draft_id: z.string().uuid(),
        expected_draft_version: z.number().int().min(1),
        accept_stale_fx: z.boolean().optional(),
        acknowledge_stage_mismatch: z.boolean().optional(),
        override_stage: z
          .enum(["preparation", "during_trip", "after_trip"])
          .optional(),
      })
    )
    .min(1)
    .max(10),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const batchIdempotencyKey = requireIdempotencyKey(request);
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 16_384);
    const body = batchSchema.parse(parsed);
    await requirePinForAiDrafts(session, request.headers.get("X-Voyara-PIN"), spaceId, body.items.map((item) => item.draft_id));
    const result = await commitBatchAiDrafts({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      batchIdempotencyKey,
      items: body.items,
    });
    scheduleSheetsSync();
    return jsonSuccess(result);
  } catch (err) {
    return jsonError(err);
  }
}

export const maxDuration = 60;
