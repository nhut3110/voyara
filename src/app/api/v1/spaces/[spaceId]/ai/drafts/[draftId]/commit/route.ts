import { requirePinForAiDrafts } from "@/server/auth/confirmation-pin";
import { scheduleSheetsSync } from "@/server/integrations/google-sheets/schedule";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { commitSingleAiDraft } from "@/server/ai/assistant";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
  requireIdempotencyKey,
} from "@/server/http/api-response";

const commitDraftSchema = z.object({
  expected_draft_version: z.number().int().min(1),
  accept_stale_fx: z.boolean().optional(),
  acknowledge_stage_mismatch: z.boolean().optional(),
  override_stage: z
    .enum(["preparation", "during_trip", "after_trip"])
    .optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; draftId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const idempotencyKey = requireIdempotencyKey(request);
    const { spaceId, draftId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 8192);
    const body = commitDraftSchema.parse(parsed);
    await requirePinForAiDrafts(session, request.headers.get("X-Voyara-PIN"), spaceId, [draftId]);
    const result = await commitSingleAiDraft({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      draftId,
      expectedDraftVersion: body.expected_draft_version,
      idempotencyKey,
      acceptStaleFx: body.accept_stale_fx,
      acknowledgeStageMismatch: body.acknowledge_stage_mismatch,
      overrideStage: body.override_stage,
    });
    scheduleSheetsSync();
    return jsonSuccess(result);
  } catch (err) {
    return jsonError(err);
  }
}

export const maxDuration = 60;
