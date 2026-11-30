import "server-only";
import { getPrivatePgPool } from "@/server/db/private-pg";

/** userId must come from the verified BFF session, never client input. */
export async function listEmailInvitationsForUser(userId:string){
  const result=await getPrivatePgPool().query(`SELECT i.id,i.role,s.name AS space_name,i.expires_at
    FROM public.space_invitations i JOIN auth.users u ON u.id=$1 AND lower(u.email)=i.target_email AND u.deleted_at IS NULL
    JOIN public.spaces s ON s.id=i.space_id AND s.owner_id=i.created_by AND s.deleted_at IS NULL AND s.status='active'
    WHERE i.revoked_at IS NULL AND i.expires_at>now() AND i.used_count<i.max_uses
      AND NOT EXISTS(SELECT 1 FROM public.space_members sm WHERE sm.space_id=s.id AND sm.user_id=$1 AND sm.removed_at IS NULL)
      AND NOT EXISTS(SELECT 1 FROM private.email_invite_decisions d WHERE d.invitation_id=i.id AND d.user_id=$1)
    ORDER BY i.created_at DESC LIMIT 50`,[userId]);
  return result.rows.map(row=>({id:String(row.id),role:row.role as "editor"|"viewer",space_name:String(row.space_name),expires_at:new Date(row.expires_at).toISOString()}));
}
