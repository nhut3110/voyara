import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import {
  getOwnerSpaceAiSettings,
  saveOwnerSpaceAiSettings,
} from "@/server/ai/settings";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

const saveSettingsSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.enum(["inherit", "disabled"]),
    allow_editors: z.boolean(),
    allow_viewers: z.boolean().optional(),
    daily_turn_limit: z.number().int().min(1).max(1000).optional(),
    expected_version: z.number().int().min(1),
  }),
  z.object({
    mode: z.literal("custom"),
    provider_name: z.string().trim().min(1).max(64).optional(),
    base_url: z.string().min(8).max(512),
    api_key: z.string().min(8).max(512),
    model_id: z.string().min(1).max(200),
    proof_id: z.string().uuid(),
    allow_editors: z.boolean(),
    allow_viewers: z.boolean().optional(),
    daily_turn_limit: z.number().int().min(1).max(1000).optional(),
    expected_version: z.number().int().min(1),
  }),
]);

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> },
) {
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId } = await context.params;
    const data = await getOwnerSpaceAiSettings({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
    return jsonSuccess(data);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> },
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 16_384);
    const input = saveSettingsSchema.parse(parsed);
    const saved = await saveOwnerSpaceAiSettings({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      input,
    });
    return jsonSuccess(saved);
  } catch (err) {
    return jsonError(err);
  }
}
