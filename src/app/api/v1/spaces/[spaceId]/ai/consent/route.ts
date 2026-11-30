import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { recordUserAiProviderConsent } from "@/server/ai/settings";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

const consentSchema = z.object({
  provider_origin: z.string().url().max(256),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 4096);
    const body = consentSchema.parse(parsed);
    const origin = new URL(body.provider_origin).origin;
    await recordUserAiProviderConsent({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      providerOrigin: origin,
    });
    return jsonSuccess({ consented: true, provider_origin: origin });
  } catch (err) {
    return jsonError(err);
  }
}
