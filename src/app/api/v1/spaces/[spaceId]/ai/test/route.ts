import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { testCandidateAiProvider } from "@/server/ai/settings";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

const testSchema = z.object({
  base_url: z.string().min(8).max(512),
  api_key: z.string().min(8).max(512),
  model_id: z.string().max(200).nullish(),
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
    const { parsed } = await readBoundedJsonBody(request, 8192);
    const body = testSchema.parse(parsed);
    const result = await testCandidateAiProvider({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      baseUrl: body.base_url,
      apiKey: body.api_key,
      modelId: body.model_id ?? null,
    });
    return jsonSuccess(result);
  } catch (err) {
    return jsonError(err);
  }
}
