import type { NextRequest } from "next/server";
import { scheduleSheetsSync } from "@/server/integrations/google-sheets/schedule";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { createUserSupabaseClient } from "@/server/db/supabase";
import {
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody<{ expected_version: number }>(
      request,
      4096
    );
    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc("rpc_set_space_archive", {
      p_space_id: spaceId,
      p_archived: false,
      p_expected_version: parsed.expected_version,
    });
    if (error) throw new Error(error.message);
    scheduleSheetsSync();
    return jsonSuccess({ space: data }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export const maxDuration = 60;
