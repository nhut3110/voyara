import type { NextRequest } from "next/server";
import { getServerAuthProviderRegistry } from "@/server/auth/providers/registry";
import { createRequestId, jsonError, verifyExactOrigin } from "@/server/http/api-response";
import { POST as googleStartPost } from "@/app/api/v1/auth/google/start/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const requestId = createRequestId();
  try {
    verifyExactOrigin(request);
    const { provider } = await context.params;
    const adapter = getServerAuthProviderRegistry().getEnabledOrThrow(provider);
    if (adapter.id === "google") {
      return googleStartPost(request);
    }
    throw new Error("PROVIDER_NOT_ENABLED");
  } catch (err) {
    return jsonError(err, requestId);
  }
}
