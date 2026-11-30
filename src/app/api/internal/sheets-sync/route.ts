import type { NextRequest } from "next/server";
import { runBoundedSheetsSyncSweep } from "@/server/integrations/google-sheets/service";
import { jsonError, jsonSuccess } from "@/server/http/api-response";

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");
    const summary = await runBoundedSheetsSyncSweep(authHeader);
    return jsonSuccess(summary);
  } catch (err) {
    return jsonError(err);
  }
}

export const maxDuration = 60;
