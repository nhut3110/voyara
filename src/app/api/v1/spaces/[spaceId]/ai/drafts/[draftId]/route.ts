import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import {
  discardActorAiDraft,
  getActorAiDraft,
  patchActorAiDraft,
} from "@/server/ai/batch-commit";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

const patchDraftSchema = z.object({
  expected_version: z.number().int().min(1),
  title: z.string().max(160).optional(),
  category_slug: z.string().max(80).optional(),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  expense_stage: z
    .enum(["preparation", "during_trip", "after_trip"])
    .optional(),
  foreign_currency: z.string().length(3).optional(),
  amount_foreign_major: z.string().max(40).optional(),
  home_paid_major: z.string().max(40).nullish(),
  manual_rate: z.string().max(40).nullish(),
  payer: z
    .union([
      z.object({
        kind: z.literal("member"),
        member_user_id: z.string().uuid(),
        name: z.null().default(null),
      }),
      z.object({
        kind: z.literal("external"),
        member_user_id: z.null().default(null),
        name: z.string().min(1).max(80),
      }),
    ])
    .nullish(),
  note: z.string().max(2000).nullish(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; draftId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId, draftId } = await context.params;
    const draft = await getActorAiDraft({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      draftId,
    });
    return jsonSuccess(draft);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; draftId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId, draftId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 16_384);
    const body = patchDraftSchema.parse(parsed);
    const updated = await patchActorAiDraft({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      draftId,
      expectedVersion: body.expected_version,
      patch: body,
    });
    return jsonSuccess(updated);
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; draftId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId, draftId } = await context.params;
    const discarded = await discardActorAiDraft({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      draftId,
    });
    return jsonSuccess(discarded);
  } catch (err) {
    return jsonError(err);
  }
}
