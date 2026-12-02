import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { manageOwnerAiProfile } from "@/server/ai/settings";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> },
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 2048);
    const input = z
      .object({
        profile_id: z.string().uuid(),
        action: z.enum(["activate", "delete"]),
        expected_version: z.number().int().positive(),
        allow_editors: z.boolean(),
    allow_viewers: z.boolean().optional(),
      })
      .strict()
      .parse(parsed);
    return jsonSuccess(
      await manageOwnerAiProfile({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
        profileId: input.profile_id,
        action: input.action,
        expectedVersion: input.expected_version,
        allowEditors: input.allow_editors,
        allowViewers: input.allow_viewers,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
