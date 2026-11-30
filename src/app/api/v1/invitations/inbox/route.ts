import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { createUserSupabaseClient } from "@/server/db/supabase";
import { sha256Hex } from "@/server/security/crypto";
import { AppError, jsonSuccess, jsonError, readBoundedJsonBody, requireIdempotencyKey } from "@/server/http/api-response";

export async function POST(request: NextRequest) {
  try {
    const session=await requireAuthenticatedSession(request,{requireCsrf:true});
    const {parsed,rawBody}=await readBoundedJsonBody(request,2048);
    const body=z.object({invitation_id:z.string().uuid(),action:z.enum(["accept","decline"])}).strict().parse(parsed);
    const pool=getPrivatePgPool();
    const invitation=await pool.query(`SELECT i.id,i.token_hash FROM public.space_invitations i
      JOIN auth.users u ON u.id=$1 AND lower(u.email)=i.target_email AND u.deleted_at IS NULL
      JOIN public.spaces s ON s.id=i.space_id AND s.owner_id=i.created_by AND s.deleted_at IS NULL AND s.status='active'
      WHERE i.id=$2`,[session.userId,body.invitation_id]);
    if(!invitation.rowCount)throw new AppError({code:"INVITATION_INVALID",message:"Lời mời không còn hiệu lực hoặc không dành cho tài khoản này.",status:404});
    if(body.action==="decline"){
      await pool.query("INSERT INTO private.email_invite_decisions(invitation_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[body.invitation_id,session.userId]);
      return jsonSuccess({declined:true});
    }
    const client=createUserSupabaseClient(session.accessToken);
    const {data,error}=await client.rpc("rpc_accept_invitation",{p_idempotency_key:requireIdempotencyKey(request),p_payload_hash:sha256Hex(rawBody),p_token_hash:invitation.rows[0].token_hash});
    if(error)throw new Error(error.message);
    return jsonSuccess({result:data});
  }catch(error){return jsonError(error);}
}
