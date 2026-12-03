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
  consent_token: z.string().regex(/^[a-f0-9]{64}$/),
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
    await recordUserAiProviderConsent({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      consentToken: body.consent_token,
    });
    return jsonSuccess({ consented: true });
  } catch (err) {
    return jsonError(err);
  }
}
