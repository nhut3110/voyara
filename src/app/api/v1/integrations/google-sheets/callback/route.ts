import { NextResponse, type NextRequest } from "next/server";
import { getServerEnv } from "@/server/env";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { handleGoogleSheetsOAuthCallback } from "@/server/integrations/google-sheets/service";

export async function GET(request: NextRequest) {
  const env = getServerEnv();
  const code = request.nextUrl.searchParams.get("code")?.trim();
  const state = request.nextUrl.searchParams.get("state")?.trim();
  const errorParam = request.nextUrl.searchParams.get("error")?.trim();

  if (errorParam || !code || !state) {
    return NextResponse.redirect(
      new URL("/spaces?sheets_error=cancelled", env.appOrigin)
    );
  }

  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId } = await handleGoogleSheetsOAuthCallback({
      sessionHash: session.sessionHash,
      userId: session.userId,
      code,
      state,
    });
    return NextResponse.redirect(
      new URL(
        `/s/${encodeURIComponent(spaceId)}/settings?tab=integrations&sheets=connected`,
        env.appOrigin
      )
    );
  } catch {
    return NextResponse.redirect(
      new URL("/spaces?sheets_error=oauth_failed", env.appOrigin)
    );
  }
}
