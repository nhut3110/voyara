-- Raise free owned-space quota to 10. Archived spaces still count; deleted spaces do not.
-- Retain the transactional quota locks on creation, restore and ownership transfer.

CREATE OR REPLACE FUNCTION public.rpc_create_space(
  p_idempotency_key text,
  p_payload_hash text,
  p_name text,
  p_description text,
  p_start_date date,
  p_end_date date,
  p_timezone text,
  p_home_currency_code char(3),
  p_trip_currency_codes text[],
  p_default_currency_code char(3),
  p_budget_home_minor numeric DEFAULT NULL,
  p_destinations jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_idem private.idempotency_keys%ROWTYPE;
  v_owned_count integer;
  v_home_scale smallint;
  v_home_selectable boolean;
  v_trip_codes text[];
  v_code text;
  v_selectable boolean;
  v_space public.spaces%ROWTYPE;
  v_dest jsonb;
  v_idx integer := 0;
  v_response jsonb;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF p_idempotency_key IS NULL OR char_length(btrim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED';
  END IF;

  -- Step 1 (R-01): Idempotency check/lock
  SELECT * INTO v_idem
  FROM private.idempotency_keys
  WHERE actor_user_id = v_uid
    AND action = 'create_space'
    AND COALESCE(space_id, '00000000-0000-0000-0000-000000000000'::uuid) = '00000000-0000-0000-0000-000000000000'::uuid
    AND idempotency_key = p_idempotency_key
    AND expires_at > now()
  FOR UPDATE;

  IF FOUND THEN
    IF v_idem.payload_hash <> p_payload_hash THEN
      RAISE EXCEPTION 'IDEMPOTENCY_PAYLOAD_MISMATCH';
    END IF;
    RETURN v_idem.response_json;
  END IF;

  -- Ensure quota row exists, then Step 2 (R-01): Lock user_space_quotas row
  INSERT INTO private.user_space_quotas (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  PERFORM 1
  FROM private.user_space_quotas
  WHERE user_id = v_uid
  FOR UPDATE;

  -- Count non-deleted spaces (active + archived BOTH count toward 2-space cap!)
  SELECT count(*)::integer INTO v_owned_count
  FROM public.spaces
  WHERE owner_id = v_uid
    AND deleted_at IS NULL;

  IF v_owned_count >= 10 THEN
    RAISE EXCEPTION 'SPACE_QUOTA_EXCEEDED';
  END IF;

  -- Validate dates & currencies
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_start_date > p_end_date OR (p_end_date - p_start_date) > 365 THEN
    RAISE EXCEPTION 'INVALID_DATE_RANGE';
  END IF;

  SELECT minor_units, selectable INTO v_home_scale, v_home_selectable
  FROM public.currency_catalog
  WHERE code = p_home_currency_code;

  IF NOT FOUND OR NOT v_home_selectable THEN
    RAISE EXCEPTION 'UNSUPPORTED_CURRENCY';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT upper(btrim(c))), '{}'::text[])
    INTO v_trip_codes
  FROM unnest(COALESCE(p_trip_currency_codes, '{}'::text[])) AS c
  WHERE btrim(c) <> '';

  IF COALESCE(array_length(v_trip_codes, 1), 0) < 1 OR array_length(v_trip_codes, 1) > 10 THEN
    RAISE EXCEPTION 'INVALID_TRIP_CURRENCIES';
  END IF;

  IF NOT (upper(btrim(p_default_currency_code)) = ANY(v_trip_codes)) THEN
    RAISE EXCEPTION 'DEFAULT_CURRENCY_NOT_IN_TRIP_LIST';
  END IF;

  FOREACH v_code IN ARRAY v_trip_codes LOOP
    SELECT selectable INTO v_selectable
    FROM public.currency_catalog
    WHERE code = v_code;
    IF NOT FOUND OR NOT v_selectable THEN
      RAISE EXCEPTION 'UNSUPPORTED_CURRENCY';
    END IF;
  END LOOP;

  IF p_destinations IS NOT NULL AND jsonb_typeof(p_destinations) = 'array' THEN
    IF jsonb_array_length(p_destinations) > 10 THEN
      RAISE EXCEPTION 'TOO_MANY_DESTINATIONS';
    END IF;
  END IF;

  INSERT INTO public.spaces (
    owner_id,
    name,
    description,
    start_date,
    end_date,
    timezone,
    home_currency_code,
    home_currency_scale,
    default_currency_code,
    budget_home_minor,
    status
  ) VALUES (
    v_uid,
    btrim(p_name),
    NULLIF(btrim(COALESCE(p_description, '')), ''),
    p_start_date,
    p_end_date,
    btrim(p_timezone),
    p_home_currency_code,
    v_home_scale,
    upper(btrim(p_default_currency_code)),
    p_budget_home_minor,
    'active'
  )
  RETURNING * INTO v_space;

  -- Insert trip currencies + home currency row
  FOREACH v_code IN ARRAY v_trip_codes LOOP
    INSERT INTO public.space_currencies (space_id, currency_code, is_trip_currency, used_in_ledger)
    VALUES (v_space.id, v_code, true, false)
    ON CONFLICT (space_id, currency_code) DO UPDATE
      SET is_trip_currency = true;
  END LOOP;

  INSERT INTO public.space_currencies (space_id, currency_code, is_trip_currency, used_in_ledger)
  VALUES (v_space.id, p_home_currency_code, (p_home_currency_code = ANY(v_trip_codes)), false)
  ON CONFLICT (space_id, currency_code) DO NOTHING;

  -- Insert destinations
  IF p_destinations IS NOT NULL AND jsonb_typeof(p_destinations) = 'array' THEN
    FOR v_dest IN SELECT * FROM jsonb_array_elements(p_destinations) LOOP
      INSERT INTO public.space_destinations (space_id, country_code, city_label, sort_order)
      VALUES (
        v_space.id,
        upper(btrim(v_dest ->> 'country_code')),
        NULLIF(btrim(COALESCE(v_dest ->> 'city_label', '')), ''),
        v_idx
      );
      v_idx := v_idx + 1;
    END LOOP;
  END IF;

  -- Insert owner membership (stored role = 'editor', owner capability derived from spaces.owner_id)
  INSERT INTO public.space_members (space_id, user_id, role)
  VALUES (v_space.id, v_uid, 'editor');

  -- Default AI settings row (inherit)
  INSERT INTO public.space_ai_settings (space_id, mode, allow_editors)
  VALUES (v_space.id, 'inherit', false);

  INSERT INTO private.security_events (
    actor_user_id, space_id, action, resource_type, resource_id, version, outcome
  ) VALUES (
    v_uid, v_space.id, 'space.create', 'space', v_space.id::text, 1, 'success'
  );

  v_response := jsonb_build_object(
    'id', v_space.id,
    'owner_id', v_space.owner_id,
    'name', v_space.name,
    'description', v_space.description,
    'start_date', v_space.start_date,
    'end_date', v_space.end_date,
    'timezone', v_space.timezone,
    'home_currency_code', v_space.home_currency_code,
    'home_currency_scale', v_space.home_currency_scale,
    'default_currency_code', v_space.default_currency_code,
    'budget_home_minor', CASE WHEN v_space.budget_home_minor IS NULL THEN NULL ELSE v_space.budget_home_minor::text END,
    'status', v_space.status,
    'version', v_space.version,
    'role', 'owner'
  );

  INSERT INTO private.idempotency_keys (
    actor_user_id, action, idempotency_key, space_id, payload_hash, status, response_json, http_status
  ) VALUES (
    v_uid, 'create_space', p_idempotency_key, NULL, p_payload_hash, 'completed', v_response, 201
  );

  RETURN v_response;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_restore_space(p_space_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_owned_count integer;
  v_space public.spaces%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  INSERT INTO private.user_space_quotas (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  -- Step 1 (R-01): Quota lock before space lock
  PERFORM 1 FROM private.user_space_quotas WHERE user_id = v_uid FOR UPDATE;

  SELECT * INTO v_space
  FROM public.spaces
  WHERE id = p_space_id
  FOR UPDATE;

  IF NOT FOUND OR v_space.owner_id <> v_uid OR v_space.deleted_at IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;

  IF v_space.deleted_at < now() - interval '30 days' THEN
    RAISE EXCEPTION 'RESTORE_WINDOW_EXPIRED';
  END IF;

  SELECT count(*)::integer INTO v_owned_count
  FROM public.spaces
  WHERE owner_id = v_uid AND deleted_at IS NULL;

  IF v_owned_count >= 10 THEN
    RAISE EXCEPTION 'SPACE_QUOTA_EXCEEDED';
  END IF;

  UPDATE public.spaces
    SET deleted_at = NULL,
        version = version + 1,
        updated_at = now()
    WHERE id = p_space_id
    RETURNING * INTO v_space;

  RETURN jsonb_build_object(
    'id', v_space.id,
    'status', v_space.status,
    'version', v_space.version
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

  IF v_recipient_owned >= 10 THEN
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
