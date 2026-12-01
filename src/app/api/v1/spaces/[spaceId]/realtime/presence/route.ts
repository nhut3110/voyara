import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { getServerEnv } from "@/server/env";
import { decryptWithKeyRing } from "@/server/security/crypto";
import { AppError, createRequestId, jsonError, jsonSuccess, readBoundedJsonBody } from "@/server/http/api-response";
const schema = z.object({ entries: z.array(z.object({ ticket: z.string().max(1000), editing: z.string().uuid().nullable() }).strict()).max(100) }).strict();
export const dynamic = "force-dynamic";
export async function POST(request: NextRequest, context: { params: Promise<{ spaceId: string }> }) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, { requireCsrf: true });
    const { spaceId } = await context.params;
    await getAuthorizedSpaceDetail({ accessToken: session.accessToken, userId: session.userId, spaceId });
    const { parsed } = await readBoundedJsonBody(request, 131072);
    const result = schema.safeParse(parsed);
    if (!result.success) throw new AppError({ code: "VALIDATION_ERROR", message: "Invalid presence", status: 422 });
    const entries = result.data.entries.flatMap(entry => {
      try {
        const [version, ciphertext, extra] = entry.ticket.split(".");
        if (!version || !ciphertext || extra) return [];
        const value = JSON.parse(decryptWithKeyRing(getServerEnv().sessionKeyRing, ciphertext, version, `presence:${spaceId}`)) as { sessionHash: string; exp: number };
        if (!/^[0-9a-f]{64}$/.test(value.sessionHash) || value.exp <= Date.now() / 1000) return [];
        return [{ sessionHash: value.sessionHash, editing: entry.editing }];
      } catch { return []; }
    });
    if (!entries.length) return jsonSuccess({ members: [] }, { requestId });
    const resultRows = await getPrivatePgPool().query(`SELECT DISTINCT ws.session_hash, ws.user_id, pr.display_name, u.raw_user_meta_data->>'avatar_url' AS avatar_url
      FROM private.web_sessions ws JOIN auth.users u ON u.id=ws.user_id AND u.deleted_at IS NULL
      JOIN public.spaces sp ON sp.id=$1 AND sp.deleted_at IS NULL
      JOIN auth.sessions aus ON aus.id=ws.auth_session_id AND aus.user_id=ws.user_id
      JOIN public.space_members sm ON sm.user_id=ws.user_id AND sm.space_id=$1 AND sm.removed_at IS NULL
      JOIN public.profiles pr ON pr.user_id=ws.user_id
      LEFT JOIN private.account_security sec ON sec.user_id=ws.user_id
      WHERE ws.session_hash = ANY($2::text[]) AND ws.revoked_at IS NULL AND ws.idle_expires_at>now() AND ws.absolute_expires_at>now()
      AND (aus.not_after IS NULL OR aus.not_after>now()) AND NOT EXISTS (SELECT 1 FROM private.revoked_auth_sessions r WHERE r.auth_session_id=ws.auth_session_id)
      AND NOT COALESCE(sec.recovery_in_progress,false)
      AND (sec.tokens_revoked_before IS NULL OR ws.auth_time >= sec.tokens_revoked_before)
      AND (ws.aal='aal2' OR (NOT COALESCE(sec.mfa_required,false) AND NOT EXISTS (SELECT 1 FROM auth.mfa_factors mf WHERE mf.user_id=ws.user_id AND mf.status::text='verified')))`, [spaceId, entries.map(x => x.sessionHash)]);
    const editingIds = entries.map(x => x.editing).filter((id): id is string => Boolean(id));
    const validExpenses = editingIds.length ? await getPrivatePgPool().query("SELECT id FROM public.expenses WHERE space_id=$1 AND deleted_at IS NULL AND id=ANY($2::uuid[])",[spaceId, editingIds]) : { rows: [] };
    const validIds = new Set(validExpenses.rows.map(row => String(row.id)));
    const members = resultRows.rows.map(row => {
      const editing = entries.find(x => x.sessionHash === row.session_hash)?.editing ?? null;
      let avatarUrl: string | null = null;
      try {
        const url = new URL(String(row.avatar_url || ""));
        if (url.protocol === "https:" && url.hostname === "lh3.googleusercontent.com" && !url.username && !url.password) avatarUrl = url.href;
      } catch { /* Fall back to initials. */ }
      return { user_id: String(row.user_id), display_name: String(row.display_name), avatar_url: avatarUrl, editing_expense_id: editing && validIds.has(editing) ? editing : null };
    });
    return jsonSuccess({ members }, { requestId });
  } catch (error) { return jsonError(error, requestId); }
}
