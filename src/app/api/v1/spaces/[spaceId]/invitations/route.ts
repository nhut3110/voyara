import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import {
  createShareLinkInvitation,
  listPendingInvitationsForOwner,
} from "@/server/collaboration/service";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createInviteSchema = z
  .object({
    role: z.enum(["viewer", "editor"]).default("viewer"),
    max_uses: z.number().int().min(1).max(20).default(1),
    target_email: z.string().trim().toLowerCase().email().max(254).nullable().optional(),
    expires_in_days: z.union([z.literal(1), z.literal(7), z.literal(30)]).default(7),
  })
  .strict();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId } = await context.params;
    const invitations = await listPendingInvitationsForOwner({
      accessToken: session.accessToken,
      spaceId,
    });
    return jsonSuccess({ invitations }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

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
    const { parsed } = await readBoundedJsonBody(request, 4096);
    const validated = createInviteSchema.safeParse(parsed ?? {});
    if (!validated.success) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Vai trò lời mời không hợp lệ.",
        status: 422,
      });
    }

    const requestOrigin = new URL(request.url).origin;
    const created = await createShareLinkInvitation({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      role: validated.data.role,
      maxUses: validated.data.max_uses,
      targetEmail: validated.data.target_email,
      expiresInDays: validated.data.expires_in_days,
      requestOrigin,
    });

    return jsonSuccess(created, { status: 201, requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
