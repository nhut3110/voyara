import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { updateOwnProfile } from "@/server/auth/profile";
import {
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { parsed } = await readBoundedJsonBody<{
      display_name: string;
      locale?: string;
    }>(request, 8192);

    const updated = await updateOwnProfile({
      accessToken: session.accessToken,
      displayName: parsed.display_name,
      locale: parsed.locale,
    });

    return jsonSuccess({ profile: updated }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
