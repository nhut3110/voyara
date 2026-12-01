import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { readActorAiJob } from "@/server/ai/jobs/service";
import { jsonSuccess, jsonError } from "@/server/http/api-response";
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; jobId: string }> },
) {
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId, jobId } = await context.params;
    const after = z.coerce
      .number()
      .int()
      .min(0)
      .max(100000)
      .parse(request.nextUrl.searchParams.get("after") ?? 0);
    return jsonSuccess(
      await readActorAiJob({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
        jobId: z.uuid().parse(jobId),
        after,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
