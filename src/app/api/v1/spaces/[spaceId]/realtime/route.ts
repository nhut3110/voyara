import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getServerEnv } from "@/server/env";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { AppError, createRequestId, jsonError, jsonSuccess, readBoundedJsonBody } from "@/server/http/api-response";
import { z } from "zod";
import { encryptWithKeyRing } from "@/server/security/crypto";
import { decodeJwt } from "jose";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// This narrow, CSRF-protected endpoint is the documented memory-only Realtime JWT exception.
export async function POST(request: NextRequest, context: { params: Promise<{ spaceId: string }> }) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, { requireCsrf: true });
    const { spaceId } = await context.params;
    const space = await getAuthorizedSpaceDetail({ accessToken: session.accessToken, userId: session.userId, spaceId });
    if (!session.authSessionId) throw new AppError({ code: "UNAUTHORIZED", message: "Phiên không hợp lệ.", status: 401 });
    const env = getServerEnv();
    const payload = decodeJwt(session.accessToken);
    if (!payload.exp) throw new AppError({ code: "UNAUTHORIZED", message: "Phiên không hợp lệ.", status: 401 });
    const ticket = encryptWithKeyRing(env.sessionKeyRing, JSON.stringify({ sessionHash: session.sessionHash, exp: payload.exp }), `presence:${space.id}`);
    return jsonSuccess({
      presence_topic: `voyara-presence:${space.id}`,
      presence_ticket: `${ticket.keyVersion}.${ticket.ciphertext}`,
      url: env.supabaseUrl, publishable_key: env.supabasePublishableKey,
      access_token: session.accessToken, expires_at: payload.exp,
      topic: `voyara:${space.id}:${session.authSessionId}`, user_id: session.userId,
    }, { requestId });
  } catch (err) { return jsonError(err, requestId); }
}

const presenceSchema = z.object({ editing_expense_id: z.string().uuid().nullable().default(null), leave: z.boolean().default(false) }).strict();

async function readRoster(spaceId: string) {
  const result = await getPrivatePgPool().query(`SELECT DISTINCT p.user_id, pr.display_name, p.editing_expense_id
    FROM private.space_presence p JOIN public.profiles pr ON pr.user_id=p.user_id
    JOIN public.space_members sm ON sm.space_id=p.space_id AND sm.user_id=p.user_id AND sm.removed_at IS NULL
    JOIN private.web_sessions ws ON ws.session_hash=p.session_hash AND ws.revoked_at IS NULL
      AND ws.idle_expires_at>now() AND ws.absolute_expires_at>now()
    WHERE p.space_id=$1 AND p.last_seen_at>now()-interval '60 seconds'
    ORDER BY p.user_id LIMIT 100`, [spaceId]);
  return result.rows;
}

export async function GET(request: NextRequest, context: { params: Promise<{ spaceId: string }> }) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId } = await context.params;
    await getAuthorizedSpaceDetail({ accessToken: session.accessToken, userId: session.userId, spaceId });
    return jsonSuccess({ members: await readRoster(spaceId) }, { requestId });
  } catch (err) { return jsonError(err, requestId); }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ spaceId: string }> }) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, { requireCsrf: true });
    const { spaceId } = await context.params;
    await getAuthorizedSpaceDetail({ accessToken: session.accessToken, userId: session.userId, spaceId });
    const { parsed } = await readBoundedJsonBody(request, 2048);
    const result = presenceSchema.safeParse(parsed);
    if (!result.success) throw new AppError({ code: "VALIDATION_ERROR", message: "Trạng thái cộng tác không hợp lệ.", status: 422 });
    const pool = getPrivatePgPool();
    const quota = await pool.query("SELECT allowed FROM private.consume_rate_limit($1,120,60)", [`presence:${session.userId}:${spaceId}`]);
    if (!quota.rows[0]?.allowed) throw new AppError({ code: "RATE_LIMITED", message: "Vui lòng thử lại sau ít giây.", status: 429, retryAfterSeconds: 60 });
    if (result.data.leave) {
      await pool.query("DELETE FROM private.space_presence WHERE space_id=$1 AND session_hash=$2", [spaceId, session.sessionHash]);
    } else {
      await pool.query(`INSERT INTO private.space_presence(space_id,session_hash,user_id,editing_expense_id)
        SELECT $1,$2,$3,e.id FROM (SELECT 1) seed LEFT JOIN public.expenses e ON e.id=$4 AND e.space_id=$1 AND e.deleted_at IS NULL
        ON CONFLICT (space_id,session_hash) DO UPDATE SET last_seen_at=now(),editing_expense_id=EXCLUDED.editing_expense_id`,
      [spaceId, session.sessionHash, session.userId, result.data.editing_expense_id]);
    }
    await pool.query("SELECT private.publish_space_event($1,'presence',NULL,0,'HEARTBEAT')", [spaceId]);
    return jsonSuccess({ members: await readRoster(spaceId) }, { requestId });
  } catch (err) { return jsonError(err, requestId); }
}
