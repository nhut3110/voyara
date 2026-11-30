ALTER TABLE public.space_invitations DROP CONSTRAINT space_invitations_max_uses_check;
ALTER TABLE public.space_invitations ADD CONSTRAINT space_invitations_max_uses_check CHECK (max_uses BETWEEN 1 AND 20);
ALTER TABLE public.space_invitations ADD COLUMN used_count integer NOT NULL DEFAULT 0 CHECK (used_count BETWEEN 0 AND max_uses);
ALTER TABLE public.space_invitations ADD COLUMN target_email text CHECK (target_email IS NULL OR (char_length(target_email) <= 254 AND target_email = lower(btrim(target_email)) AND position('@' IN target_email)>1));
UPDATE public.space_invitations SET used_count=1 WHERE consumed_at IS NOT NULL;
CREATE TABLE private.invitation_claims (
  invitation_id uuid NOT NULL REFERENCES public.space_invitations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (invitation_id,user_id)
);
INSERT INTO private.invitation_claims(invitation_id,user_id,claimed_at)
SELECT id,consumed_by,consumed_at FROM public.space_invitations WHERE consumed_by IS NOT NULL AND consumed_at IS NOT NULL;
REVOKE ALL ON private.invitation_claims FROM PUBLIC,anon,authenticated;
GRANT SELECT (used_count,target_email) ON public.space_invitations TO authenticated;

DROP FUNCTION public.rpc_create_invitation(uuid,text,text);
CREATE FUNCTION public.rpc_create_invitation(p_space_id uuid,p_role text,p_token_hash text,
  p_max_uses integer DEFAULT 1,p_target_email text DEFAULT NULL,p_expires_in_days integer DEFAULT 7)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,private,auth AS $$
DECLARE v_uid uuid:=auth.uid(); v_space public.spaces%ROWTYPE; v_inv public.space_invitations%ROWTYPE; v_pending integer;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF p_role NOT IN ('editor','viewer') THEN RAISE EXCEPTION 'INVALID_ROLE'; END IF;
  IF p_max_uses IS NULL OR p_max_uses NOT BETWEEN 1 AND 20 OR p_expires_in_days NOT IN (1,7,30)
    OR p_expires_in_days IS NULL OR char_length(p_token_hash)<>64 THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
  IF p_target_email IS NOT NULL AND (p_max_uses<>1 OR char_length(p_target_email)>254 OR position('@' IN p_target_email)<2) THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
  SELECT * INTO v_space FROM public.spaces WHERE id=p_space_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF v_space.owner_id<>v_uid THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_space.status<>'active' THEN RAISE EXCEPTION 'SPACE_ARCHIVED_READ_ONLY'; END IF;
  SELECT count(*) INTO v_pending FROM public.space_invitations WHERE space_id=p_space_id AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at>now();
  IF v_pending>=20 THEN RAISE EXCEPTION 'SPACE_MEMBER_CAPACITY_REACHED'; END IF;
  INSERT INTO public.space_invitations(space_id,role,token_hash,max_uses,target_email,created_by,expires_at)
  VALUES(p_space_id,p_role,p_token_hash,p_max_uses,NULLIF(lower(btrim(p_target_email)),''),v_uid,now()+make_interval(days=>p_expires_in_days)) RETURNING * INTO v_inv;
  RETURN jsonb_build_object('id',v_inv.id,'space_id',v_inv.space_id,'role',v_inv.role,'max_uses',v_inv.max_uses,'used_count',0,'target_email',v_inv.target_email,'expires_at',v_inv.expires_at,'created_at',v_inv.created_at);
END $$;
REVOKE ALL ON FUNCTION public.rpc_create_invitation(uuid,text,text,integer,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_create_invitation(uuid,text,text,integer,text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_rotate_invitation(p_space_id uuid,p_invitation_id uuid,p_new_token_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,private AS $$
DECLARE v_uid uuid:=auth.uid(); v_space public.spaces%ROWTYPE; v_old public.space_invitations%ROWTYPE; v_new public.space_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT * INTO v_space FROM public.spaces WHERE id=p_space_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF v_space.owner_id<>v_uid THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_space.status<>'active' THEN RAISE EXCEPTION 'SPACE_ARCHIVED_READ_ONLY'; END IF;
  SELECT * INTO v_old FROM public.space_invitations WHERE id=p_invitation_id AND space_id=p_space_id FOR UPDATE;
  IF NOT FOUND OR v_old.revoked_at IS NOT NULL OR v_old.consumed_at IS NOT NULL OR v_old.expires_at<=now() THEN RAISE EXCEPTION 'INVITATION_NOT_ACTIVE'; END IF;
  UPDATE public.space_invitations SET revoked_at=now() WHERE id=v_old.id;
  INSERT INTO public.space_invitations(space_id,role,token_hash,max_uses,target_email,created_by,expires_at)
  VALUES(p_space_id,v_old.role,p_new_token_hash,v_old.max_uses-v_old.used_count,v_old.target_email,v_uid,v_old.expires_at) RETURNING * INTO v_new;
  RETURN jsonb_build_object('id',v_new.id,'space_id',v_new.space_id,'role',v_new.role,'expires_at',v_new.expires_at,'created_at',v_new.created_at,'max_uses',v_new.max_uses,'used_count',0,'target_email',v_new.target_email);
END $$;

CREATE OR REPLACE FUNCTION public.rpc_inspect_invitation(p_token_hash text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,private,auth AS $$
DECLARE v_uid uuid:=auth.uid(); v_inv public.space_invitations%ROWTYPE; v_space public.spaces%ROWTYPE; v_role text;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT * INTO v_inv FROM public.space_invitations WHERE token_hash=p_token_hash;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
  SELECT * INTO v_space FROM public.spaces WHERE id=v_inv.space_id AND deleted_at IS NULL AND status='active';
  IF NOT FOUND OR v_inv.revoked_at IS NOT NULL OR v_inv.expires_at<=now() OR v_inv.created_by<>v_space.owner_id THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
  IF v_inv.target_email IS NOT NULL AND NOT EXISTS(SELECT 1 FROM auth.users WHERE id=v_uid AND lower(email)=v_inv.target_email AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
  v_role:=private.effective_space_role(v_space.id,v_uid);
  IF v_inv.used_count>=v_inv.max_uses AND NOT EXISTS(SELECT 1 FROM private.invitation_claims WHERE invitation_id=v_inv.id AND user_id=v_uid) THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
  RETURN jsonb_build_object('invitation_id',v_inv.id,'space_id',v_space.id,'space_name',v_space.name,'role',v_inv.role,'expires_at',v_inv.expires_at,'already_member',v_role IS NOT NULL,'existing_role',v_role);
END $$;

CREATE OR REPLACE FUNCTION public.rpc_accept_invitation(p_idempotency_key text,p_payload_hash text,p_token_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,private,auth AS $$
DECLARE v_uid uuid:=auth.uid(); v_inv public.space_invitations%ROWTYPE; v_space public.spaces%ROWTYPE; v_role text; v_count integer; v_idem private.idempotency_keys%ROWTYPE; v_response jsonb;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF p_idempotency_key IS NULL OR char_length(p_idempotency_key)<8 THEN RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED'; END IF;
  -- Serialize identical retries even before an idempotency row exists.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text||':accept:'||p_idempotency_key,0));
  SELECT * INTO v_idem FROM private.idempotency_keys WHERE actor_user_id=v_uid AND action='accept_invitation' AND space_id IS NULL AND idempotency_key=p_idempotency_key AND expires_at>now();
  IF FOUND THEN
    IF v_idem.payload_hash<>p_payload_hash THEN RAISE EXCEPTION 'IDEMPOTENCY_PAYLOAD_MISMATCH'; END IF;
    RETURN v_idem.response_json;
  END IF;
  SELECT * INTO v_inv FROM public.space_invitations WHERE token_hash=p_token_hash;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
  SELECT * INTO v_space FROM public.spaces WHERE id=v_inv.space_id AND deleted_at IS NULL AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
  SELECT * INTO v_inv FROM public.space_invitations WHERE id=v_inv.id FOR UPDATE;
  IF v_inv.revoked_at IS NOT NULL OR v_inv.expires_at<=now() OR v_inv.created_by<>v_space.owner_id THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
  IF v_inv.target_email IS NOT NULL AND NOT EXISTS(SELECT 1 FROM auth.users WHERE id=v_uid AND lower(email)=v_inv.target_email AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
  v_role:=private.effective_space_role(v_space.id,v_uid);
  IF EXISTS(SELECT 1 FROM private.invitation_claims WHERE invitation_id=v_inv.id AND user_id=v_uid) THEN
    IF v_role IS NULL THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
    RETURN jsonb_build_object('space_id',v_space.id,'role',v_role,'joined',true);
  END IF;
  IF v_role IS NOT NULL THEN RAISE EXCEPTION 'ALREADY_SPACE_MEMBER'; END IF;
  IF v_inv.used_count>=v_inv.max_uses THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
  SELECT count(*) INTO v_count FROM public.space_members WHERE space_id=v_space.id AND removed_at IS NULL;
  IF v_count>=20 THEN RAISE EXCEPTION 'SPACE_MEMBER_CAPACITY_REACHED'; END IF;
  INSERT INTO public.space_members(space_id,user_id,role) VALUES(v_space.id,v_uid,v_inv.role)
  ON CONFLICT(space_id,user_id) DO UPDATE SET role=EXCLUDED.role,joined_at=now(),removed_at=NULL;
  INSERT INTO private.invitation_claims(invitation_id,user_id) VALUES(v_inv.id,v_uid);
  UPDATE public.space_invitations SET used_count=used_count+1,
    consumed_by=CASE WHEN used_count+1>=max_uses THEN v_uid ELSE NULL END,
    consumed_at=CASE WHEN used_count+1>=max_uses THEN now() ELSE NULL END WHERE id=v_inv.id;
  v_response:=jsonb_build_object('space_id',v_space.id,'role',v_inv.role,'joined',true);
  INSERT INTO private.idempotency_keys(actor_user_id,action,idempotency_key,space_id,payload_hash,status,response_json,http_status)
  VALUES(v_uid,'accept_invitation',p_idempotency_key,NULL,p_payload_hash,'completed',v_response,200);
  RETURN v_response;
END $$;
