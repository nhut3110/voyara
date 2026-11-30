-- Additive launch hardening: require live sessions and reject deleted identities.
CREATE OR REPLACE FUNCTION private.access_session_allowed()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, private, auth
AS $$
DECLARE
  v_uid uuid;
  v_claims_raw text;
  v_claims jsonb;
  v_session_id_txt text;
  v_session_id uuid;
  v_aal text;
  v_iat bigint;
  v_sec private.account_security%ROWTYPE;
  v_has_sec boolean := false;
  v_has_verified_mfa boolean := false;
  v_live_session_exists boolean := false;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  v_claims_raw := current_setting('request.jwt.claims', true);
  IF v_claims_raw IS NULL OR v_claims_raw = '' THEN
    RETURN false;
  END IF;
  v_claims := v_claims_raw::jsonb;

  v_session_id_txt := NULLIF(v_claims ->> 'session_id', '');
  IF v_session_id_txt IS NULL THEN RETURN false; END IF;
  IF v_session_id_txt IS NOT NULL THEN
    BEGIN
      v_session_id := v_session_id_txt::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RETURN false;
    END;

    IF EXISTS (
      SELECT 1 FROM private.revoked_auth_sessions ras
      WHERE ras.auth_session_id = v_session_id
    ) THEN
      RETURN false;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM auth.sessions s
      WHERE s.id = v_session_id
        AND s.user_id = v_uid
        AND (s.not_after IS NULL OR s.not_after > now())
    ) INTO v_live_session_exists;

    IF NOT v_live_session_exists THEN
      RETURN false;
    END IF;
  END IF;

  SELECT * INTO v_sec
  FROM private.account_security a
  WHERE a.user_id = v_uid;
  v_has_sec := FOUND;

  IF v_has_sec THEN
    IF v_sec.recovery_in_progress THEN
      RETURN false;
    END IF;

    IF v_sec.tokens_revoked_before IS NOT NULL THEN
      IF (v_claims ? 'iat') THEN
        v_iat := (v_claims ->> 'iat')::bigint;
        IF to_timestamp(v_iat) < v_sec.tokens_revoked_before THEN
          RETURN false;
        END IF;
      ELSE
        RETURN false;
      END IF;
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM auth.mfa_factors mf
    WHERE mf.user_id = v_uid
      AND mf.status::text = 'verified'
  ) INTO v_has_verified_mfa;

  IF (v_has_sec AND v_sec.mfa_required) OR v_has_verified_mfa THEN
    v_aal := COALESCE(v_claims ->> 'aal', 'aal1');
    IF v_aal <> 'aal2' THEN
      RETURN false;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE id = v_uid AND deleted_at IS NOT NULL) THEN RETURN false; END IF;
  RETURN true;
END;
$$;


-- Supabase may assign role-specific default EXECUTE privileges: remove them explicitly.
DO $$
DECLARE fn regprocedure;
BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname LIKE 'rpc_%'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', fn);
  END LOOP;
END $$;

-- Production credentials require Vault; never silently fall back to plaintext storage.
CREATE OR REPLACE FUNCTION private.vault_store_secret(p_secret text, p_name text DEFAULT 'voyara_secret')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, private, public AS $$
DECLARE v_id uuid;
BEGIN
  IF p_secret IS NULL OR length(p_secret)=0 THEN RAISE EXCEPTION 'VAULT_EMPTY_SECRET'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='vault' AND p.proname='create_secret') THEN
    RAISE EXCEPTION 'VAULT_UNAVAILABLE';
  END IF;
  EXECUTE 'SELECT vault.create_secret($1, $2)' INTO v_id USING p_secret,p_name;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION private.vault_store_secret(text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.vault_store_secret(text,text) TO service_role;
NOTIFY pgrst, 'reload schema';

-- Trusted reauth proof must survive direct Data API calls, not only BFF checks.
CREATE OR REPLACE FUNCTION private.require_recent_reauth()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,private,auth AS $$
BEGIN
  IF NOT private.access_session_allowed() OR NOT EXISTS (
    SELECT 1 FROM private.web_sessions ws
    WHERE ws.user_id=auth.uid()
      AND ws.auth_session_id::text=(current_setting('request.jwt.claims',true)::jsonb->>'session_id')
      AND ws.reauth_verified_at >= now()-interval '5 minutes'
      AND ws.reauth_verified_at <= now()
      AND ws.revoked_at IS NULL AND NOT ws.recovery_scoped
      AND ws.idle_expires_at > now() AND ws.absolute_expires_at > now()
  ) THEN RAISE EXCEPTION 'REAUTH_REQUIRED'; END IF;
END $$;
REVOKE ALL ON FUNCTION private.require_recent_reauth() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.rpc_soft_delete_space(
  p_space_id uuid,
  p_expected_version integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_space public.spaces%ROWTYPE;
  v_ai_secret uuid;
  v_sheet_secret uuid;
BEGIN
  PERFORM private.require_recent_reauth();
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- Lock quota row first (R-01)
  PERFORM 1 FROM private.user_space_quotas WHERE user_id = v_uid FOR UPDATE;

  SELECT * INTO v_space
  FROM public.spaces
  WHERE id = p_space_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  IF v_space.owner_id <> v_uid THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_space.version <> p_expected_version THEN
    RAISE EXCEPTION 'VERSION_CONFLICT';
  END IF;

  -- Detach & purge AI Vault secret immediately; set explicit disabled mode so restore never revives or auto-enables AI
  SELECT vault_secret_id INTO v_ai_secret
  FROM private.ai_credentials
  WHERE space_id = p_space_id;

  IF v_ai_secret IS NOT NULL THEN
    DELETE FROM private.ai_credentials WHERE space_id = p_space_id;
    PERFORM private.vault_delete_secret(v_ai_secret);
  END IF;

  INSERT INTO public.space_ai_settings (space_id, mode, key_present, credential_version)
  VALUES (p_space_id, 'disabled', false, 0)
  ON CONFLICT (space_id) DO UPDATE
    SET mode = 'disabled',
        key_present = false,
        selected_model_id = NULL,
        base_url = NULL,
        provider_registry_id = NULL,
        credential_version = public.space_ai_settings.credential_version + 1,
        version = public.space_ai_settings.version + 1,
        updated_at = now();

  -- Revoke invitations & pending ownership transfers
  UPDATE public.space_invitations
    SET revoked_at = now()
    WHERE space_id = p_space_id
      AND revoked_at IS NULL
      AND consumed_at IS NULL;

  UPDATE private.owner_transfer_requests
    SET revoked_at = now()
    WHERE space_id = p_space_id
      AND accepted_at IS NULL
      AND revoked_at IS NULL;

  -- Disconnect Google Sheets & purge refresh grant
  FOR v_sheet_secret IN
    SELECT g.vault_refresh_secret_id
    FROM private.google_oauth_grants g
    JOIN private.google_sheet_connections c ON c.id = g.connection_id
    WHERE c.space_id = p_space_id AND g.revoked_at IS NULL
  LOOP
    PERFORM private.vault_delete_secret(v_sheet_secret);
  END LOOP;

  UPDATE private.google_oauth_grants g
    SET revoked_at = now()
    FROM private.google_sheet_connections c
    WHERE c.id = g.connection_id AND c.space_id = p_space_id AND g.revoked_at IS NULL;

  UPDATE private.google_sheet_connections
    SET state = 'disconnected',
        disconnected_at = now(),
        generation = generation + 1,
        updated_at = now()
    WHERE space_id = p_space_id AND disconnected_at IS NULL;

  UPDATE private.sheet_sync_outbox
    SET ack_state = 'cancelled'
    WHERE space_id = p_space_id AND ack_state = 'pending';

  UPDATE public.spaces
    SET deleted_at = now(),
        version = version + 1,
        updated_at = now()
    WHERE id = p_space_id
    RETURNING * INTO v_space;

  INSERT INTO private.security_events (
    actor_user_id, space_id, action, resource_type, resource_id, version, outcome
  ) VALUES (
    v_uid, p_space_id, 'space.delete', 'space', p_space_id::text, v_space.version, 'success'
  );

  RETURN jsonb_build_object('id', v_space.id, 'deleted_at', v_space.deleted_at);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_create_ownership_transfer(
  p_space_id uuid,
  p_to_user_id uuid,
  p_expected_space_version integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_space public.spaces%ROWTYPE;
  v_req private.owner_transfer_requests%ROWTYPE;
BEGIN
  PERFORM private.require_recent_reauth();
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_space FROM public.spaces WHERE id = p_space_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF v_space.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_space.version <> p_expected_space_version THEN RAISE EXCEPTION 'VERSION_CONFLICT'; END IF;
  IF p_to_user_id = v_uid THEN RAISE EXCEPTION 'INVALID_TRANSFER_TARGET'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.space_members
    WHERE space_id = p_space_id
      AND user_id = p_to_user_id
      AND role = 'editor'
      AND removed_at IS NULL
  ) THEN
    RAISE EXCEPTION 'TRANSFER_REQUIRES_ACTIVE_EDITOR';
  END IF;

  UPDATE private.owner_transfer_requests
    SET revoked_at = now()
    WHERE space_id = p_space_id AND accepted_at IS NULL AND revoked_at IS NULL;

  INSERT INTO private.owner_transfer_requests (
    space_id, from_user_id, to_user_id, expected_space_version, expires_at
  ) VALUES (
    p_space_id, v_uid, p_to_user_id, v_space.version, now() + interval '24 hours'
  )
  RETURNING * INTO v_req;

  RETURN jsonb_build_object(
    'id', v_req.id,
    'space_id', v_req.space_id,
    'to_user_id', v_req.to_user_id,
    'expires_at', v_req.expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_accept_ownership_transfer(p_transfer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req private.owner_transfer_requests%ROWTYPE;
  v_space public.spaces%ROWTYPE;
  v_u1 uuid;
  v_u2 uuid;
  v_recipient_owned integer;
  v_ai_secret uuid;
  v_sheet_secret uuid;
BEGIN
  PERFORM private.require_recent_reauth();
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_req FROM private.owner_transfer_requests WHERE id = p_transfer_id;
  IF NOT FOUND OR v_req.to_user_id <> v_uid THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;

  INSERT INTO private.user_space_quotas (user_id) VALUES (v_req.from_user_id) ON CONFLICT DO NOTHING;
  INSERT INTO private.user_space_quotas (user_id) VALUES (v_req.to_user_id) ON CONFLICT DO NOTHING;

  -- Step 1 (R-01): Lock user_space_quotas ordered ascending by UUID!
  IF v_req.from_user_id::text < v_req.to_user_id::text THEN
    v_u1 := v_req.from_user_id;
    v_u2 := v_req.to_user_id;
  ELSE
    v_u1 := v_req.to_user_id;
    v_u2 := v_req.from_user_id;
  END IF;

  PERFORM 1 FROM private.user_space_quotas WHERE user_id = v_u1 FOR UPDATE;
  PERFORM 1 FROM private.user_space_quotas WHERE user_id = v_u2 FOR UPDATE;

  -- Step 2 (R-01): Lock space row, then transfer request row
  SELECT * INTO v_space
  FROM public.spaces
  WHERE id = v_req.space_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;

  SELECT * INTO v_req
  FROM private.owner_transfer_requests
  WHERE id = p_transfer_id
  FOR UPDATE;

  IF v_req.accepted_at IS NOT NULL
     OR v_req.revoked_at IS NOT NULL
     OR v_req.expires_at <= now()
     OR v_space.owner_id <> v_req.from_user_id THEN
    RAISE EXCEPTION 'TRANSFER_INVALID_OR_EXPIRED';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.space_members
    WHERE space_id = v_space.id
      AND user_id = v_uid
      AND role = 'editor'
      AND removed_at IS NULL
  ) THEN
    RAISE EXCEPTION 'TRANSFER_REQUIRES_ACTIVE_EDITOR';
  END IF;

  SELECT count(*)::integer INTO v_recipient_owned
  FROM public.spaces
  WHERE owner_id = v_uid AND deleted_at IS NULL;

  IF v_recipient_owned >= 2 THEN
    RAISE EXCEPTION 'SPACE_QUOTA_EXCEEDED';
  END IF;

  -- Detach previous owner's personal AI credential & disable AI
  SELECT vault_secret_id INTO v_ai_secret FROM private.ai_credentials WHERE space_id = v_space.id;
  IF v_ai_secret IS NOT NULL THEN
    DELETE FROM private.ai_credentials WHERE space_id = v_space.id;
    PERFORM private.vault_delete_secret(v_ai_secret);
  END IF;

  INSERT INTO public.space_ai_settings (space_id, mode, key_present, credential_version)
  VALUES (v_space.id, 'disabled', false, 0)
  ON CONFLICT (space_id) DO UPDATE
    SET mode = 'disabled',
        key_present = false,
        selected_model_id = NULL,
        base_url = NULL,
        provider_registry_id = NULL,
        allow_editors = false,
        credential_version = public.space_ai_settings.credential_version + 1,
        version = public.space_ai_settings.version + 1,
        updated_at = now();

  -- Revoke old owner's pending invitations & Google Sheets grant
  UPDATE public.space_invitations
    SET revoked_at = now()
    WHERE space_id = v_space.id AND revoked_at IS NULL AND consumed_at IS NULL;

  FOR v_sheet_secret IN
    SELECT g.vault_refresh_secret_id
    FROM private.google_oauth_grants g
    JOIN private.google_sheet_connections c ON c.id = g.connection_id
    WHERE c.space_id = v_space.id AND g.revoked_at IS NULL
  LOOP
    PERFORM private.vault_delete_secret(v_sheet_secret);
  END LOOP;

  UPDATE private.google_oauth_grants g
    SET revoked_at = now()
    FROM private.google_sheet_connections c
    WHERE c.id = g.connection_id AND c.space_id = v_space.id AND g.revoked_at IS NULL;

  UPDATE private.google_sheet_connections
    SET state = 'disconnected',
        disconnected_at = now(),
        generation = generation + 1,
        updated_at = now()
    WHERE space_id = v_space.id AND disconnected_at IS NULL;

  UPDATE private.sheet_sync_outbox
    SET ack_state = 'cancelled'
    WHERE space_id = v_space.id AND ack_state = 'pending';

  -- Swap owner; old owner remains active editor
  UPDATE public.spaces
    SET owner_id = v_uid,
        version = version + 1,
        updated_at = now()
    WHERE id = v_space.id
    RETURNING * INTO v_space;

  UPDATE public.space_members
    SET role = 'editor', removed_at = NULL
    WHERE space_id = v_space.id AND user_id IN (v_req.from_user_id, v_uid);

  UPDATE private.owner_transfer_requests
    SET accepted_at = now()
    WHERE id = p_transfer_id;

  RETURN jsonb_build_object(
    'space_id', v_space.id,
    'new_owner_id', v_uid,
    'version', v_space.version
  );
END;
$$;
