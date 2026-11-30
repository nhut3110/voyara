-- Voyara v1 Migration 03: RLS policies, column/table grants, and canonical lock-ordered RPCs

-- 1. Helper functions in private schema (fixed search_path, non-recursive)
CREATE OR REPLACE FUNCTION private.is_space_member(
  p_space_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT
    p_user_id IS NOT NULL
    AND p_user_id = auth.uid()
    AND private.access_session_allowed()
    AND EXISTS (
      SELECT 1
      FROM public.spaces s
      JOIN public.space_members sm
        ON sm.space_id = s.id
      WHERE s.id = p_space_id
        AND s.deleted_at IS NULL
        AND sm.user_id = p_user_id
        AND sm.removed_at IS NULL
    );
$$;

CREATE OR REPLACE FUNCTION private.effective_space_role(
  p_space_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_owner_id uuid;
  v_member_role text;
BEGIN
  IF p_user_id IS NULL OR p_user_id <> auth.uid() OR NOT private.access_session_allowed() THEN
    RETURN NULL;
  END IF;

  SELECT s.owner_id, sm.role
    INTO v_owner_id, v_member_role
  FROM public.spaces s
  JOIN public.space_members sm
    ON sm.space_id = s.id
  WHERE s.id = p_space_id
    AND s.deleted_at IS NULL
    AND sm.user_id = p_user_id
    AND sm.removed_at IS NULL;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_owner_id = p_user_id THEN
    RETURN 'owner';
  END IF;

  RETURN v_member_role;
END;
$$;

CREATE OR REPLACE FUNCTION private.can_view_profile(p_target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT
    private.access_session_allowed()
    AND (
      p_target_user_id = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.space_members me
        JOIN public.spaces s ON s.id = me.space_id
        JOIN public.space_members peer ON peer.space_id = s.id
        WHERE me.user_id = auth.uid()
          AND me.removed_at IS NULL
          AND s.deleted_at IS NULL
          AND peer.user_id = p_target_user_id
      )
    );
$$;

REVOKE ALL ON FUNCTION private.is_space_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.effective_space_role(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.can_view_profile(uuid) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION private.is_space_member(uuid, uuid) TO authenticated;
    GRANT EXECUTE ON FUNCTION private.effective_space_role(uuid, uuid) TO authenticated;
    GRANT EXECUTE ON FUNCTION private.can_view_profile(uuid) TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION private.is_space_member(uuid, uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION private.effective_space_role(uuid, uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION private.can_view_profile(uuid) TO service_role;
  END IF;
END
$$;

-- 2. Enable + FORCE RLS on every public table
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles',
    'spaces',
    'space_currencies',
    'space_destinations',
    'space_members',
    'space_invitations',
    'attachments',
    'fx_snapshots',
    'expenses',
    'space_ai_settings',
    'ai_conversations',
    'ai_messages'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END
$$;

-- 3. Explicit least-privilege table & column grants (deny all direct client DML)
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
    GRANT SELECT ON public.currency_catalog, public.categories TO anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
    GRANT SELECT ON
      public.currency_catalog,
      public.categories,
      public.profiles,
      public.spaces,
      public.space_currencies,
      public.space_destinations,
      public.space_members,
      public.attachments,
      public.fx_snapshots,
      public.expenses,
      public.space_ai_settings,
      public.ai_conversations,
      public.ai_messages
    TO authenticated;

    -- Column-level grant on space_invitations: NEVER expose token_hash via Data API
    GRANT SELECT (
      id,
      space_id,
      role,
      max_uses,
      created_by,
      created_at,
      expires_at,
      consumed_by,
      consumed_at,
      revoked_at
    ) ON public.space_invitations TO authenticated;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
  END IF;
END
$$;

-- 4. RLS SELECT policies
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT USING (private.can_view_profile(user_id));

DROP POLICY IF EXISTS spaces_select ON public.spaces;
CREATE POLICY spaces_select ON public.spaces
  FOR SELECT USING (private.is_space_member(id, auth.uid()));

DROP POLICY IF EXISTS space_currencies_select ON public.space_currencies;
CREATE POLICY space_currencies_select ON public.space_currencies
  FOR SELECT USING (private.is_space_member(space_id, auth.uid()));

DROP POLICY IF EXISTS space_destinations_select ON public.space_destinations;
CREATE POLICY space_destinations_select ON public.space_destinations
  FOR SELECT USING (private.is_space_member(space_id, auth.uid()));

DROP POLICY IF EXISTS space_members_select ON public.space_members;
CREATE POLICY space_members_select ON public.space_members
  FOR SELECT USING (private.is_space_member(space_id, auth.uid()));

DROP POLICY IF EXISTS space_invitations_owner_select ON public.space_invitations;
CREATE POLICY space_invitations_owner_select ON public.space_invitations
  FOR SELECT USING (private.effective_space_role(space_id, auth.uid()) = 'owner');

DROP POLICY IF EXISTS attachments_select ON public.attachments;
CREATE POLICY attachments_select ON public.attachments
  FOR SELECT USING (
    deleted_at IS NULL
    AND private.is_space_member(space_id, auth.uid())
  );

DROP POLICY IF EXISTS fx_snapshots_select ON public.fx_snapshots;
CREATE POLICY fx_snapshots_select ON public.fx_snapshots
  FOR SELECT USING (private.access_session_allowed());

DROP POLICY IF EXISTS expenses_select ON public.expenses;
CREATE POLICY expenses_select ON public.expenses
  FOR SELECT USING (
    deleted_at IS NULL
    AND private.is_space_member(space_id, auth.uid())
  );

DROP POLICY IF EXISTS space_ai_settings_owner_select ON public.space_ai_settings;
CREATE POLICY space_ai_settings_owner_select ON public.space_ai_settings
  FOR SELECT USING (private.effective_space_role(space_id, auth.uid()) = 'owner');

DROP POLICY IF EXISTS ai_conversations_private_select ON public.ai_conversations;
CREATE POLICY ai_conversations_private_select ON public.ai_conversations
  FOR SELECT USING (
    deleted_at IS NULL
    AND user_id = auth.uid()
    AND private.is_space_member(space_id, auth.uid())
  );

DROP POLICY IF EXISTS ai_messages_private_select ON public.ai_messages;
CREATE POLICY ai_messages_private_select ON public.ai_messages
  FOR SELECT USING (
    user_id = auth.uid()
    AND private.is_space_member(space_id, auth.uid())
  );

-- 5. Internal helper: enqueue Google Sheets outbox marker when an active connection exists
-- Assumes caller ALREADY holds FOR UPDATE lock on public.spaces(p_space_id) per R-01 lock order!
CREATE OR REPLACE FUNCTION private.bump_space_export_outbox(
  p_space_id uuid,
  p_resource_type text,
  p_resource_id uuid,
  p_event_type text
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_seq bigint;
  v_has_active_conn boolean := false;
BEGIN
  UPDATE public.spaces
    SET export_sequence = export_sequence + 1,
        updated_at = now()
    WHERE id = p_space_id
    RETURNING export_sequence INTO v_seq;

  SELECT EXISTS (
    SELECT 1
    FROM private.google_sheet_connections gsc
    WHERE gsc.space_id = p_space_id
      AND gsc.disconnected_at IS NULL
      AND gsc.state NOT IN ('disabled', 'disconnected')
  ) INTO v_has_active_conn;

  IF v_has_active_conn THEN
    INSERT INTO private.sheet_sync_outbox (
      space_id,
      source_sequence,
      resource_type,
      resource_id,
      event_type,
      ack_state
    ) VALUES (
      p_space_id,
      v_seq,
      p_resource_type,
      p_resource_id,
      p_event_type,
      'pending'
    );
  END IF;

  RETURN v_seq;
END;
$$;

-- 6. Profile bootstrap & update RPCs
CREATE OR REPLACE FUNCTION public.rpc_bootstrap_profile(
  p_display_name text,
  p_locale text DEFAULT 'vi-VN'
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_name text;
  v_clean_locale text;
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  v_clean_name := regexp_replace(btrim(COALESCE(p_display_name, '')), '\s+', ' ', 'g');
  IF char_length(v_clean_name) = 0 THEN
    v_clean_name := 'Du khách Voyara';
  END IF;
  v_clean_name := left(v_clean_name, 80);
  v_clean_locale := COALESCE(NULLIF(btrim(p_locale), ''), 'vi-VN');

  INSERT INTO private.user_space_quotas (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO private.account_security (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.profiles (user_id, display_name, locale, onboarding_complete)
  VALUES (v_uid, v_clean_name, v_clean_locale, true)
  ON CONFLICT (user_id) DO UPDATE
    SET updated_at = public.profiles.updated_at
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_update_profile(
  p_display_name text,
  p_locale text DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_name text;
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  v_clean_name := regexp_replace(btrim(COALESCE(p_display_name, '')), '\s+', ' ', 'g');
  IF char_length(v_clean_name) < 1 OR char_length(v_clean_name) > 80 THEN
    RAISE EXCEPTION 'INVALID_DISPLAY_NAME';
  END IF;

  UPDATE public.profiles
    SET display_name = v_clean_name,
        locale = COALESCE(NULLIF(btrim(p_locale), ''), locale),
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_profile;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  RETURN v_profile;
END;
$$;

-- 7. Transactional Space Creation with 2-Space Quota Serialization (R-01 lock order)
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

  IF v_owned_count >= 2 THEN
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

-- 8. Update Space Metadata / Currencies / Cover (Owner only + optimistic version + home freeze)
CREATE OR REPLACE FUNCTION public.rpc_update_space(
  p_space_id uuid,
  p_expected_version integer,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_clear_description boolean DEFAULT false,
  p_start_date date DEFAULT NULL,
  p_end_date date DEFAULT NULL,
  p_timezone text DEFAULT NULL,
  p_home_currency_code char(3) DEFAULT NULL,
  p_trip_currency_codes text[] DEFAULT NULL,
  p_default_currency_code char(3) DEFAULT NULL,
  p_budget_home_minor numeric DEFAULT NULL,
  p_clear_budget boolean DEFAULT false,
  p_cover_attachment_id uuid DEFAULT NULL,
  p_clear_cover boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_space public.spaces%ROWTYPE;
  v_new_start date;
  v_new_end date;
  v_new_home char(3);
  v_new_home_scale smallint;
  v_new_default char(3);
  v_trip_codes text[];
  v_code text;
  v_selectable boolean;
  v_att public.attachments%ROWTYPE;
  v_out_of_range_count integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_space
  FROM public.spaces
  WHERE id = p_space_id
    AND deleted_at IS NULL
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

  v_new_start := COALESCE(p_start_date, v_space.start_date);
  v_new_end := COALESCE(p_end_date, v_space.end_date);
  IF v_new_start > v_new_end OR (v_new_end - v_new_start) > 365 THEN
    RAISE EXCEPTION 'INVALID_DATE_RANGE';
  END IF;

  v_new_home := COALESCE(p_home_currency_code, v_space.home_currency_code);
  v_new_home_scale := v_space.home_currency_scale;
  IF v_new_home <> v_space.home_currency_code THEN
    IF v_space.ledger_started_at IS NOT NULL THEN
      RAISE EXCEPTION 'HOME_CURRENCY_FROZEN';
    END IF;
    SELECT minor_units, selectable INTO v_new_home_scale, v_selectable
    FROM public.currency_catalog
    WHERE code = v_new_home;
    IF NOT FOUND OR NOT v_selectable THEN
      RAISE EXCEPTION 'UNSUPPORTED_CURRENCY';
    END IF;
  END IF;

  IF p_trip_currency_codes IS NOT NULL THEN
    SELECT COALESCE(array_agg(DISTINCT upper(btrim(c))), '{}'::text[])
      INTO v_trip_codes
    FROM unnest(p_trip_currency_codes) AS c
    WHERE btrim(c) <> '';

    IF COALESCE(array_length(v_trip_codes, 1), 0) < 1 OR array_length(v_trip_codes, 1) > 10 THEN
      RAISE EXCEPTION 'INVALID_TRIP_CURRENCIES';
    END IF;

    FOREACH v_code IN ARRAY v_trip_codes LOOP
      SELECT selectable INTO v_selectable FROM public.currency_catalog WHERE code = v_code;
      IF NOT FOUND OR NOT v_selectable THEN
        RAISE EXCEPTION 'UNSUPPORTED_CURRENCY';
      END IF;
    END LOOP;

    v_new_default := COALESCE(upper(btrim(p_default_currency_code)), v_space.default_currency_code);
    IF NOT (v_new_default = ANY(v_trip_codes)) THEN
      RAISE EXCEPTION 'DEFAULT_CURRENCY_NOT_IN_TRIP_LIST';
    END IF;

    -- Keep used_in_ledger rows intact; only flip is_trip_currency flags
    UPDATE public.space_currencies
      SET is_trip_currency = (currency_code = ANY(v_trip_codes))
      WHERE space_id = p_space_id;

    DELETE FROM public.space_currencies
      WHERE space_id = p_space_id
        AND NOT is_trip_currency
        AND NOT used_in_ledger
        AND currency_code <> v_new_home;

    FOREACH v_code IN ARRAY v_trip_codes LOOP
      INSERT INTO public.space_currencies (space_id, currency_code, is_trip_currency)
      VALUES (p_space_id, v_code, true)
      ON CONFLICT (space_id, currency_code) DO UPDATE
        SET is_trip_currency = true;
    END LOOP;
  ELSE
    v_new_default := COALESCE(upper(btrim(p_default_currency_code)), v_space.default_currency_code);
    IF NOT EXISTS (
      SELECT 1 FROM public.space_currencies
      WHERE space_id = p_space_id AND currency_code = v_new_default AND is_trip_currency = true
    ) THEN
      RAISE EXCEPTION 'DEFAULT_CURRENCY_NOT_IN_TRIP_LIST';
    END IF;
  END IF;

  IF p_cover_attachment_id IS NOT NULL AND NOT p_clear_cover THEN
    SELECT * INTO v_att
    FROM public.attachments
    WHERE id = p_cover_attachment_id
      AND space_id = p_space_id
      AND purpose = 'space_cover'
      AND state = 'ready'
      AND deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVALID_ATTACHMENT';
    END IF;
  END IF;

  UPDATE public.spaces
    SET name = COALESCE(NULLIF(btrim(p_name), ''), name),
        description = CASE
          WHEN p_clear_description THEN NULL
          WHEN p_description IS NOT NULL THEN NULLIF(btrim(p_description), '')
          ELSE description
        END,
        start_date = v_new_start,
        end_date = v_new_end,
        timezone = COALESCE(NULLIF(btrim(p_timezone), ''), timezone),
        home_currency_code = v_new_home,
        home_currency_scale = v_new_home_scale,
        default_currency_code = v_new_default,
        budget_home_minor = CASE
          WHEN p_clear_budget THEN NULL
          WHEN p_budget_home_minor IS NOT NULL THEN p_budget_home_minor
          ELSE budget_home_minor
        END,
        cover_attachment_id = CASE
          WHEN p_clear_cover THEN NULL
          WHEN p_cover_attachment_id IS NOT NULL THEN p_cover_attachment_id
          ELSE cover_attachment_id
        END,
        version = version + 1,
        updated_at = now()
    WHERE id = p_space_id
    RETURNING * INTO v_space;

  PERFORM private.bump_space_export_outbox(p_space_id, 'space', p_space_id, 'metadata');

  SELECT count(*)::integer INTO v_out_of_range_count
  FROM public.expenses
  WHERE space_id = p_space_id
    AND deleted_at IS NULL
    AND expense_stage = 'during_trip'
    AND (expense_date < v_space.start_date OR expense_date > v_space.end_date);

  INSERT INTO private.security_events (
    actor_user_id, space_id, action, resource_type, resource_id, version, outcome
  ) VALUES (
    v_uid, p_space_id, 'space.update', 'space', p_space_id::text, v_space.version, 'success'
  );

  RETURN jsonb_build_object(
    'id', v_space.id,
    'version', v_space.version,
    'name', v_space.name,
    'start_date', v_space.start_date,
    'end_date', v_space.end_date,
    'home_currency_code', v_space.home_currency_code,
    'default_currency_code', v_space.default_currency_code,
    'budget_home_minor', CASE WHEN v_space.budget_home_minor IS NULL THEN NULL ELSE v_space.budget_home_minor::text END,
    'out_of_range_during_trip_count', v_out_of_range_count
  );
END;
$$;

-- 9. Archive / Unarchive / Soft Delete / Restore Space
CREATE OR REPLACE FUNCTION public.rpc_set_space_archive(
  p_space_id uuid,
  p_archived boolean,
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
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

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

  UPDATE public.spaces
    SET status = CASE WHEN p_archived THEN 'archived' ELSE 'active' END,
        version = version + 1,
        updated_at = now()
    WHERE id = p_space_id
    RETURNING * INTO v_space;

  IF p_archived THEN
    UPDATE private.google_sheet_connections
      SET state = 'paused_archived', updated_at = now()
      WHERE space_id = p_space_id
        AND disconnected_at IS NULL
        AND state NOT IN ('disabled', 'disconnected');
  ELSE
    UPDATE private.google_sheet_connections
      SET state = 'syncing', updated_at = now()
      WHERE space_id = p_space_id
        AND disconnected_at IS NULL
        AND state = 'paused_archived';
  END IF;

  RETURN jsonb_build_object(
    'id', v_space.id,
    'status', v_space.status,
    'version', v_space.version
  );
END;
$$;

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

  IF v_owned_count >= 2 THEN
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

-- 10. Transactional Expense Create / Update / Delete RPCs (R-01 lock order)
CREATE OR REPLACE FUNCTION public.rpc_create_expense(
  p_idempotency_key text,
  p_payload_hash text,
  p_space_id uuid,
  p_category_slug text,
  p_title text,
  p_note text,
  p_expense_date date,
  p_expense_stage text,
  p_acknowledge_stage_mismatch boolean,
  p_payer_kind text,
  p_payer_user_id uuid,
  p_payer_name text,
  p_payer_name_normalized text,
  p_foreign_currency_code char(3),
  p_amount_foreign_minor numeric,
  p_amount_home_minor numeric,
  p_fx_mode text,
  p_rate_home_per_foreign numeric,
  p_quote_grant_id uuid DEFAULT NULL,
  p_accept_stale boolean DEFAULT false,
  p_attachment_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_idem private.idempotency_keys%ROWTYPE;
  v_space public.spaces%ROWTYPE;
  v_role text;
  v_today_space date;
  v_mismatch boolean := false;
  v_foreign_scale smallint;
  v_foreign_selectable boolean;
  v_cat_active boolean;
  v_payer_snapshot text;
  v_grant private.fx_quote_grants%ROWTYPE;
  v_snap public.fx_snapshots%ROWTYPE;
  v_fx_snapshot_id uuid := NULL;
  v_fx_observed_date date := NULL;
  v_fx_provider text := NULL;
  v_att public.attachments%ROWTYPE;
  v_exp public.expenses%ROWTYPE;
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
    AND action = 'create_expense'
    AND COALESCE(space_id, '00000000-0000-0000-0000-000000000000'::uuid) = p_space_id
    AND idempotency_key = p_idempotency_key
    AND expires_at > now()
  FOR UPDATE;

  IF FOUND THEN
    IF v_idem.payload_hash <> p_payload_hash THEN
      RAISE EXCEPTION 'IDEMPOTENCY_PAYLOAD_MISMATCH';
    END IF;
    RETURN v_idem.response_json;
  END IF;

  -- Step 2 (R-01): Lock parent space row first
  SELECT * INTO v_space
  FROM public.spaces
  WHERE id = p_space_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;

  v_role := private.effective_space_role(p_space_id, v_uid);
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  IF v_role NOT IN ('owner', 'editor') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_space.status <> 'active' THEN
    RAISE EXCEPTION 'SPACE_ARCHIVED_READ_ONLY';
  END IF;

  -- Validate actual payment date <= today in space timezone
  v_today_space := (now() AT TIME ZONE v_space.timezone)::date;
  IF p_expense_date > v_today_space THEN
    RAISE EXCEPTION 'FUTURE_EXPENSE_DATE';
  END IF;

  -- Stage vs planned range mismatch warning check
  IF (p_expense_stage = 'during_trip' AND (p_expense_date < v_space.start_date OR p_expense_date > v_space.end_date))
     OR (p_expense_stage = 'preparation' AND p_expense_date > v_space.end_date)
     OR (p_expense_stage = 'after_trip' AND p_expense_date < v_space.start_date) THEN
    v_mismatch := true;
    IF NOT COALESCE(p_acknowledge_stage_mismatch, false) THEN
      RAISE EXCEPTION 'STAGE_DATE_MISMATCH_CONFIRMATION_REQUIRED';
    END IF;
  END IF;

  -- Validate category & original currency
  SELECT active INTO v_cat_active FROM public.categories WHERE slug = p_category_slug;
  IF NOT FOUND OR NOT v_cat_active THEN
    RAISE EXCEPTION 'INVALID_CATEGORY';
  END IF;

  SELECT minor_units, selectable INTO v_foreign_scale, v_foreign_selectable
  FROM public.currency_catalog
  WHERE code = p_foreign_currency_code;

  IF NOT FOUND OR NOT v_foreign_selectable THEN
    RAISE EXCEPTION 'UNSUPPORTED_CURRENCY';
  END IF;

  -- Validate payer
  IF p_payer_kind = 'member' THEN
    IF p_payer_user_id IS NULL OR p_payer_name IS NOT NULL THEN
      RAISE EXCEPTION 'PAYER_INPUT_CONFLICT';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.space_members
      WHERE space_id = p_space_id AND user_id = p_payer_user_id AND removed_at IS NULL
    ) THEN
      RAISE EXCEPTION 'PAYER_INVALID_MEMBER';
    END IF;
    SELECT display_name INTO v_payer_snapshot
    FROM public.profiles
    WHERE user_id = p_payer_user_id;
    v_payer_snapshot := COALESCE(v_payer_snapshot, 'Thành viên');
  ELSIF p_payer_kind = 'external' THEN
    IF p_payer_user_id IS NOT NULL OR p_payer_name IS NULL OR p_payer_name_normalized IS NULL THEN
      RAISE EXCEPTION 'PAYER_INPUT_CONFLICT';
    END IF;
    v_payer_snapshot := btrim(p_payer_name);
  ELSE
    RAISE EXCEPTION 'PAYER_INPUT_CONFLICT';
  END IF;

  -- Validate FX mode & scoped quote grant
  IF p_foreign_currency_code = v_space.home_currency_code THEN
    IF p_fx_mode <> 'identity' OR p_amount_foreign_minor <> p_amount_home_minor OR p_rate_home_per_foreign <> 1 THEN
      RAISE EXCEPTION 'FX_INPUT_CONFLICT';
    END IF;
  ELSE
    IF p_fx_mode = 'identity' THEN
      RAISE EXCEPTION 'FX_INPUT_CONFLICT';
    END IF;
    IF p_fx_mode = 'api_quote' THEN
      IF p_quote_grant_id IS NULL THEN
        RAISE EXCEPTION 'FX_QUOTE_REQUIRED';
      END IF;
      SELECT * INTO v_grant
      FROM private.fx_quote_grants
      WHERE id = p_quote_grant_id AND space_id = p_space_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'FX_QUOTE_INVALID';
      END IF;
      IF v_grant.expires_at <= now() THEN
        RAISE EXCEPTION 'FX_QUOTE_EXPIRED';
      END IF;
      IF v_grant.requested_for_expense_date <> p_expense_date THEN
        RAISE EXCEPTION 'FX_QUOTE_DATE_MISMATCH';
      END IF;
      IF v_grant.observed_lag_hours > 168 THEN
        RAISE EXCEPTION 'FX_MANUAL_REQUIRED';
      END IF;
      IF (v_grant.stale_acceptance_required OR v_grant.observed_lag_hours > 72) AND NOT COALESCE(p_accept_stale, false) THEN
        RAISE EXCEPTION 'FX_STALE_CONFIRMATION_REQUIRED';
      END IF;

      SELECT * INTO v_snap FROM public.fx_snapshots WHERE id = v_grant.snapshot_id;
      IF NOT FOUND OR v_snap.base_code <> p_foreign_currency_code OR v_snap.quote_code <> v_space.home_currency_code THEN
        RAISE EXCEPTION 'FX_QUOTE_PAIR_MISMATCH';
      END IF;
      IF ROUND((p_amount_foreign_minor::numeric / (10::numeric ^ v_foreign_scale)) * v_snap.rate * (10::numeric ^ v_space.home_currency_scale), 0) <> p_amount_home_minor THEN
        RAISE EXCEPTION 'FX_QUOTE_TAMPERED';
      END IF;
      v_fx_snapshot_id := v_snap.id;
      v_fx_observed_date := v_snap.observed_date;
      v_fx_provider := v_snap.provider;
    END IF;
  END IF;

  -- Validate optional attachment
  IF p_attachment_id IS NOT NULL THEN
    SELECT * INTO v_att
    FROM public.attachments
    WHERE id = p_attachment_id
      AND space_id = p_space_id
      AND purpose = 'expense_memory'
      AND state = 'ready'
      AND deleted_at IS NULL
    FOR UPDATE;
    IF NOT FOUND OR v_att.expense_id IS NOT NULL THEN
      RAISE EXCEPTION 'INVALID_ATTACHMENT';
    END IF;
  END IF;

  INSERT INTO public.expenses (
    space_id,
    category_slug,
    title,
    note,
    expense_date,
    expense_stage,
    stage_date_mismatch_acknowledged,
    payer_kind,
    payer_user_id,
    payer_name,
    payer_name_normalized,
    payer_display_name_snapshot,
    created_by,
    foreign_currency_code,
    foreign_currency_scale,
    home_currency_code,
    home_currency_scale,
    amount_foreign_minor,
    amount_home_minor,
    fx_mode,
    rate_home_per_foreign,
    fx_snapshot_id,
    fx_observed_date,
    fx_provider,
    attachment_id
  ) VALUES (
    p_space_id,
    p_category_slug,
    btrim(p_title),
    NULLIF(btrim(COALESCE(p_note, '')), ''),
    p_expense_date,
    p_expense_stage,
    v_mismatch,
    p_payer_kind,
    p_payer_user_id,
    CASE WHEN p_payer_kind = 'external' THEN btrim(p_payer_name) ELSE NULL END,
    CASE WHEN p_payer_kind = 'external' THEN p_payer_name_normalized ELSE NULL END,
    v_payer_snapshot,
    v_uid,
    p_foreign_currency_code,
    v_foreign_scale,
    v_space.home_currency_code,
    v_space.home_currency_scale,
    p_amount_foreign_minor,
    p_amount_home_minor,
    p_fx_mode,
    p_rate_home_per_foreign,
    v_fx_snapshot_id,
    v_fx_observed_date,
    v_fx_provider,
    p_attachment_id
  )
  RETURNING * INTO v_exp;

  IF p_attachment_id IS NOT NULL THEN
    UPDATE public.attachments
      SET expense_id = v_exp.id
      WHERE id = p_attachment_id AND space_id = p_space_id;
  END IF;

  -- Record historical currency usage without changing owner trip settings
  INSERT INTO public.space_currencies (space_id, currency_code, is_trip_currency, used_in_ledger)
  VALUES (p_space_id, p_foreign_currency_code, false, true)
  ON CONFLICT (space_id, currency_code) DO UPDATE
    SET used_in_ledger = true;

  -- Freeze home currency forever once first ledger entry commits
  IF v_space.ledger_started_at IS NULL THEN
    UPDATE public.spaces
      SET ledger_started_at = now()
      WHERE id = p_space_id;
  END IF;

  INSERT INTO private.expense_revisions (
    space_id, expense_id, version, actor_user_id, operation, before_snapshot, after_snapshot
  ) VALUES (
    p_space_id,
    v_exp.id,
    1,
    v_uid,
    'create',
    NULL,
    jsonb_build_object(
      'category_slug', v_exp.category_slug,
      'expense_date', v_exp.expense_date,
      'expense_stage', v_exp.expense_stage,
      'foreign_currency_code', v_exp.foreign_currency_code,
      'amount_foreign_minor', v_exp.amount_foreign_minor::text,
      'amount_home_minor', v_exp.amount_home_minor::text,
      'fx_mode', v_exp.fx_mode,
      'rate_home_per_foreign', v_exp.rate_home_per_foreign::text
    )
  );

  PERFORM private.bump_space_export_outbox(p_space_id, 'expense', v_exp.id, 'upsert');

  INSERT INTO private.security_events (
    actor_user_id, space_id, action, resource_type, resource_id, version, outcome
  ) VALUES (
    v_uid, p_space_id, 'expense.create', 'expense', v_exp.id::text, 1, 'success'
  );

  v_response := jsonb_build_object(
    'id', v_exp.id,
    'space_id', v_exp.space_id,
    'category_slug', v_exp.category_slug,
    'title', v_exp.title,
    'note', v_exp.note,
    'expense_date', v_exp.expense_date,
    'expense_stage', v_exp.expense_stage,
    'payer_kind', v_exp.payer_kind,
    'payer_user_id', v_exp.payer_user_id,
    'payer_name', v_exp.payer_name,
    'payer_display_name_snapshot', v_exp.payer_display_name_snapshot,
    'created_by', v_exp.created_by,
    'foreign_currency_code', v_exp.foreign_currency_code,
    'foreign_currency_scale', v_exp.foreign_currency_scale,
    'home_currency_code', v_exp.home_currency_code,
    'home_currency_scale', v_exp.home_currency_scale,
    'amount_foreign_minor', v_exp.amount_foreign_minor::text,
    'amount_home_minor', v_exp.amount_home_minor::text,
    'fx_mode', v_exp.fx_mode,
    'rate_home_per_foreign', trim_scale(v_exp.rate_home_per_foreign)::text,
    'fx_observed_date', v_exp.fx_observed_date,
    'fx_provider', v_exp.fx_provider,
    'attachment_id', v_exp.attachment_id,
    'version', v_exp.version,
    'created_at', v_exp.created_at,
    'updated_at', v_exp.updated_at
  );

  INSERT INTO private.idempotency_keys (
    actor_user_id, action, idempotency_key, space_id, payload_hash, status, response_json, http_status
  ) VALUES (
    v_uid, 'create_expense', p_idempotency_key, p_space_id, p_payload_hash, 'completed', v_response, 201
  );

  RETURN v_response;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_update_expense(
  p_space_id uuid,
  p_expense_id uuid,
  p_expected_version integer,
  p_title text DEFAULT NULL,
  p_category_slug text DEFAULT NULL,
  p_update_note boolean DEFAULT false,
  p_note text DEFAULT NULL,
  p_expense_date date DEFAULT NULL,
  p_expense_stage text DEFAULT NULL,
  p_acknowledge_stage_mismatch boolean DEFAULT false,
  p_update_payer boolean DEFAULT false,
  p_payer_kind text DEFAULT NULL,
  p_payer_user_id uuid DEFAULT NULL,
  p_payer_name text DEFAULT NULL,
  p_payer_name_normalized text DEFAULT NULL,
  p_update_money boolean DEFAULT false,
  p_foreign_currency_code char(3) DEFAULT NULL,
  p_amount_foreign_minor numeric DEFAULT NULL,
  p_amount_home_minor numeric DEFAULT NULL,
  p_fx_mode text DEFAULT NULL,
  p_rate_home_per_foreign numeric DEFAULT NULL,
  p_quote_grant_id uuid DEFAULT NULL,
  p_accept_stale boolean DEFAULT false,
  p_update_attachment boolean DEFAULT false,
  p_attachment_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_space public.spaces%ROWTYPE;
  v_exp public.expenses%ROWTYPE;
  v_before jsonb;
  v_role text;
  v_next_date date;
  v_next_stage text;
  v_mismatch boolean;
  v_today_space date;
  v_payer_kind text;
  v_payer_uid uuid;
  v_payer_name text;
  v_payer_norm text;
  v_payer_snap text;
  v_foreign_code char(3);
  v_foreign_scale smallint;
  v_foreign_selectable boolean;
  v_amount_foreign numeric;
  v_amount_home numeric;
  v_fx_mode text;
  v_rate numeric;
  v_snap_id uuid;
  v_obs_date date;
  v_provider text;
  v_grant private.fx_quote_grants%ROWTYPE;
  v_snap public.fx_snapshots%ROWTYPE;
  v_old_att uuid;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- Step 1 (R-01): Lock space BEFORE expense!
  SELECT * INTO v_space
  FROM public.spaces
  WHERE id = p_space_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;

  v_role := private.effective_space_role(p_space_id, v_uid);
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  IF v_role NOT IN ('owner', 'editor') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_space.status <> 'active' THEN
    RAISE EXCEPTION 'SPACE_ARCHIVED_READ_ONLY';
  END IF;

  -- Step 2 (R-01): Lock expense row matching BOTH space_id and expense_id
  SELECT * INTO v_exp
  FROM public.expenses
  WHERE id = p_expense_id
    AND space_id = p_space_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;

  IF v_role = 'editor' AND v_exp.created_by <> v_uid THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  IF v_exp.version <> p_expected_version THEN
    RAISE EXCEPTION 'VERSION_CONFLICT';
  END IF;

  v_before := jsonb_build_object(
    'category_slug', v_exp.category_slug,
    'expense_date', v_exp.expense_date,
    'expense_stage', v_exp.expense_stage,
    'foreign_currency_code', v_exp.foreign_currency_code,
    'amount_foreign_minor', v_exp.amount_foreign_minor::text,
    'amount_home_minor', v_exp.amount_home_minor::text,
    'fx_mode', v_exp.fx_mode,
    'rate_home_per_foreign', v_exp.rate_home_per_foreign::text
  );

  v_next_date := COALESCE(p_expense_date, v_exp.expense_date);
  v_next_stage := COALESCE(p_expense_stage, v_exp.expense_stage);
  v_today_space := (now() AT TIME ZONE v_space.timezone)::date;
  IF v_next_date > v_today_space THEN
    RAISE EXCEPTION 'FUTURE_EXPENSE_DATE';
  END IF;

  v_mismatch := v_exp.stage_date_mismatch_acknowledged;
  IF p_expense_date IS NOT NULL OR p_expense_stage IS NOT NULL THEN
    IF (v_next_stage = 'during_trip' AND (v_next_date < v_space.start_date OR v_next_date > v_space.end_date))
       OR (v_next_stage = 'preparation' AND v_next_date > v_space.end_date)
       OR (v_next_stage = 'after_trip' AND v_next_date < v_space.start_date) THEN
      v_mismatch := true;
      IF NOT COALESCE(p_acknowledge_stage_mismatch, false) THEN
        RAISE EXCEPTION 'STAGE_DATE_MISMATCH_CONFIRMATION_REQUIRED';
      END IF;
    ELSE
      v_mismatch := false;
    END IF;
  END IF;

  -- Preserve historical payer when unchanged (even if historical member later left space!)
  IF p_update_payer THEN
    v_payer_kind := p_payer_kind;
    IF v_payer_kind = 'member' THEN
      IF p_payer_user_id IS NULL OR p_payer_name IS NOT NULL THEN
        RAISE EXCEPTION 'PAYER_INPUT_CONFLICT';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.space_members
        WHERE space_id = p_space_id AND user_id = p_payer_user_id AND removed_at IS NULL
      ) THEN
        RAISE EXCEPTION 'PAYER_INVALID_MEMBER';
      END IF;
      v_payer_uid := p_payer_user_id;
      v_payer_name := NULL;
      v_payer_norm := NULL;
      SELECT display_name INTO v_payer_snap FROM public.profiles WHERE user_id = p_payer_user_id;
      v_payer_snap := COALESCE(v_payer_snap, 'Thành viên');
    ELSIF v_payer_kind = 'external' THEN
      IF p_payer_user_id IS NOT NULL OR p_payer_name IS NULL OR p_payer_name_normalized IS NULL THEN
        RAISE EXCEPTION 'PAYER_INPUT_CONFLICT';
      END IF;
      v_payer_uid := NULL;
      v_payer_name := btrim(p_payer_name);
      v_payer_norm := p_payer_name_normalized;
      v_payer_snap := v_payer_name;
    ELSE
      RAISE EXCEPTION 'PAYER_INPUT_CONFLICT';
    END IF;
  ELSE
    v_payer_kind := v_exp.payer_kind;
    v_payer_uid := v_exp.payer_user_id;
    v_payer_name := v_exp.payer_name;
    v_payer_norm := v_exp.payer_name_normalized;
    v_payer_snap := v_exp.payer_display_name_snapshot;
  END IF;

  -- Preserve saved money/FX when unchanged (e.g. title/category/note/stage-only edits)
  IF p_update_money THEN
    v_foreign_code := COALESCE(p_foreign_currency_code, v_exp.foreign_currency_code);
    SELECT minor_units, selectable INTO v_foreign_scale, v_foreign_selectable
    FROM public.currency_catalog WHERE code = v_foreign_code;
    IF NOT FOUND OR NOT v_foreign_selectable THEN
      RAISE EXCEPTION 'UNSUPPORTED_CURRENCY';
    END IF;
    v_amount_foreign := p_amount_foreign_minor;
    v_amount_home := p_amount_home_minor;
    v_fx_mode := p_fx_mode;
    v_rate := p_rate_home_per_foreign;
    v_snap_id := NULL;
    v_obs_date := NULL;
    v_provider := NULL;

    IF v_fx_mode = 'api_quote' THEN
      IF p_quote_grant_id IS NULL THEN
        RAISE EXCEPTION 'FX_QUOTE_REQUIRED';
      END IF;
      SELECT * INTO v_grant
      FROM private.fx_quote_grants
      WHERE id = p_quote_grant_id AND space_id = p_space_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'FX_QUOTE_INVALID'; END IF;
      IF v_grant.expires_at <= now() THEN RAISE EXCEPTION 'FX_QUOTE_EXPIRED'; END IF;
      IF v_grant.requested_for_expense_date <> v_next_date THEN RAISE EXCEPTION 'FX_QUOTE_DATE_MISMATCH'; END IF;
      IF v_grant.observed_lag_hours > 168 THEN RAISE EXCEPTION 'FX_MANUAL_REQUIRED'; END IF;
      IF (v_grant.stale_acceptance_required OR v_grant.observed_lag_hours > 72) AND NOT COALESCE(p_accept_stale, false) THEN
        RAISE EXCEPTION 'FX_STALE_CONFIRMATION_REQUIRED';
      END IF;
      SELECT * INTO v_snap FROM public.fx_snapshots WHERE id = v_grant.snapshot_id;
      IF NOT FOUND OR v_snap.base_code <> v_foreign_code OR v_snap.quote_code <> v_space.home_currency_code THEN
        RAISE EXCEPTION 'FX_QUOTE_PAIR_MISMATCH';
      END IF;
      IF ROUND((v_amount_foreign::numeric / (10::numeric ^ v_foreign_scale)) * v_snap.rate * (10::numeric ^ v_space.home_currency_scale), 0) <> v_amount_home THEN
        RAISE EXCEPTION 'FX_QUOTE_TAMPERED';
      END IF;
      v_snap_id := v_snap.id;
      v_obs_date := v_snap.observed_date;
      v_provider := v_snap.provider;
    END IF;

    INSERT INTO public.space_currencies (space_id, currency_code, is_trip_currency, used_in_ledger)
    VALUES (p_space_id, v_foreign_code, false, true)
    ON CONFLICT (space_id, currency_code) DO UPDATE SET used_in_ledger = true;
  ELSE
    -- If expense_date changed while existing fx_mode is api_quote, require new FX review!
    IF p_expense_date IS NOT NULL AND p_expense_date <> v_exp.expense_date AND v_exp.fx_mode = 'api_quote' THEN
      RAISE EXCEPTION 'FX_QUOTE_REQUIRED_FOR_NEW_DATE';
    END IF;
    v_foreign_code := v_exp.foreign_currency_code;
    v_foreign_scale := v_exp.foreign_currency_scale;
    v_amount_foreign := v_exp.amount_foreign_minor;
    v_amount_home := v_exp.amount_home_minor;
    v_fx_mode := v_exp.fx_mode;
    v_rate := v_exp.rate_home_per_foreign;
    v_snap_id := v_exp.fx_snapshot_id;
    v_obs_date := v_exp.fx_observed_date;
    v_provider := v_exp.fx_provider;
  END IF;

  v_old_att := v_exp.attachment_id;
  IF p_update_attachment THEN
    IF p_attachment_id IS NOT NULL AND p_attachment_id <> COALESCE(v_old_att, '00000000-0000-0000-0000-000000000000'::uuid) THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.attachments
        WHERE id = p_attachment_id
          AND space_id = p_space_id
          AND purpose = 'expense_memory'
          AND state = 'ready'
          AND deleted_at IS NULL
          AND (expense_id IS NULL OR expense_id = p_expense_id)
      ) THEN
        RAISE EXCEPTION 'INVALID_ATTACHMENT';
      END IF;
    END IF;
  END IF;

  UPDATE public.expenses
    SET title = COALESCE(NULLIF(btrim(p_title), ''), title),
        category_slug = COALESCE(p_category_slug, category_slug),
        note = CASE
          WHEN p_update_note THEN NULLIF(btrim(COALESCE(p_note, '')), '')
          ELSE note
        END,
        expense_date = v_next_date,
        expense_stage = v_next_stage,
        stage_date_mismatch_acknowledged = v_mismatch,
        payer_kind = v_payer_kind,
        payer_user_id = v_payer_uid,
        payer_name = v_payer_name,
        payer_name_normalized = v_payer_norm,
        payer_display_name_snapshot = v_payer_snap,
        foreign_currency_code = v_foreign_code,
        foreign_currency_scale = v_foreign_scale,
        amount_foreign_minor = v_amount_foreign,
        amount_home_minor = v_amount_home,
        fx_mode = v_fx_mode,
        rate_home_per_foreign = v_rate,
        fx_snapshot_id = v_snap_id,
        fx_observed_date = v_obs_date,
        fx_provider = v_provider,
        attachment_id = CASE
          WHEN p_update_attachment THEN p_attachment_id
          ELSE attachment_id
        END,
        version = version + 1,
        updated_at = now()
    WHERE id = p_expense_id AND space_id = p_space_id
    RETURNING * INTO v_exp;

  IF p_update_attachment THEN
    IF v_old_att IS NOT NULL AND v_old_att IS DISTINCT FROM p_attachment_id THEN
      UPDATE public.attachments
        SET expense_id = NULL, expires_at = now()
        WHERE id = v_old_att AND space_id = p_space_id;
    END IF;
    IF p_attachment_id IS NOT NULL THEN
      UPDATE public.attachments
        SET expense_id = v_exp.id
        WHERE id = p_attachment_id AND space_id = p_space_id;
    END IF;
  END IF;

  INSERT INTO private.expense_revisions (
    space_id, expense_id, version, actor_user_id, operation, before_snapshot, after_snapshot
  ) VALUES (
    p_space_id,
    v_exp.id,
    v_exp.version,
    v_uid,
    'update',
    v_before,
    jsonb_build_object(
      'category_slug', v_exp.category_slug,
      'expense_date', v_exp.expense_date,
      'expense_stage', v_exp.expense_stage,
      'foreign_currency_code', v_exp.foreign_currency_code,
      'amount_foreign_minor', v_exp.amount_foreign_minor::text,
      'amount_home_minor', v_exp.amount_home_minor::text,
      'fx_mode', v_exp.fx_mode,
      'rate_home_per_foreign', v_exp.rate_home_per_foreign::text
    )
  );

  PERFORM private.bump_space_export_outbox(p_space_id, 'expense', v_exp.id, 'upsert');

  RETURN jsonb_build_object(
    'id', v_exp.id,
    'space_id', v_exp.space_id,
    'category_slug', v_exp.category_slug,
    'title', v_exp.title,
    'note', v_exp.note,
    'expense_date', v_exp.expense_date,
    'expense_stage', v_exp.expense_stage,
    'payer_kind', v_exp.payer_kind,
    'payer_user_id', v_exp.payer_user_id,
    'payer_name', v_exp.payer_name,
    'payer_display_name_snapshot', v_exp.payer_display_name_snapshot,
    'created_by', v_exp.created_by,
    'foreign_currency_code', v_exp.foreign_currency_code,
    'foreign_currency_scale', v_exp.foreign_currency_scale,
    'home_currency_code', v_exp.home_currency_code,
    'home_currency_scale', v_exp.home_currency_scale,
    'amount_foreign_minor', v_exp.amount_foreign_minor::text,
    'amount_home_minor', v_exp.amount_home_minor::text,
    'fx_mode', v_exp.fx_mode,
    'rate_home_per_foreign', trim_scale(v_exp.rate_home_per_foreign)::text,
    'fx_observed_date', v_exp.fx_observed_date,
    'fx_provider', v_exp.fx_provider,
    'attachment_id', v_exp.attachment_id,
    'version', v_exp.version,
    'updated_at', v_exp.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_delete_expense(
  p_space_id uuid,
  p_expense_id uuid,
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
  v_exp public.expenses%ROWTYPE;
  v_role text;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- Step 1 (R-01): Lock space BEFORE expense!
  SELECT * INTO v_space
  FROM public.spaces
  WHERE id = p_space_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  v_role := private.effective_space_role(p_space_id, v_uid);
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF v_role NOT IN ('owner', 'editor') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_space.status <> 'active' THEN RAISE EXCEPTION 'SPACE_ARCHIVED_READ_ONLY'; END IF;

  SELECT * INTO v_exp
  FROM public.expenses
  WHERE id = p_expense_id AND space_id = p_space_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF v_role = 'editor' AND v_exp.created_by <> v_uid THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_exp.version <> p_expected_version THEN
    RAISE EXCEPTION 'VERSION_CONFLICT';
  END IF;

  IF v_exp.attachment_id IS NOT NULL THEN
    UPDATE public.attachments
      SET expense_id = NULL, expires_at = now()
      WHERE id = v_exp.attachment_id AND space_id = p_space_id;
  END IF;

  UPDATE public.expenses
    SET attachment_id = NULL,
        deleted_at = now(),
        version = version + 1,
        updated_at = now()
    WHERE id = p_expense_id AND space_id = p_space_id
    RETURNING * INTO v_exp;

  INSERT INTO private.expense_revisions (
    space_id, expense_id, version, actor_user_id, operation, before_snapshot, after_snapshot
  ) VALUES (
    p_space_id,
    v_exp.id,
    v_exp.version,
    v_uid,
    'delete',
    jsonb_build_object('amount_home_minor', v_exp.amount_home_minor::text),
    NULL
  );

  PERFORM private.bump_space_export_outbox(p_space_id, 'expense', v_exp.id, 'delete');

  RETURN jsonb_build_object('id', v_exp.id, 'deleted_at', v_exp.deleted_at, 'version', v_exp.version);
END;
$$;

-- 11. Collaboration RPCs: Invitations, Member Management, Leave & Ownership Transfer
CREATE OR REPLACE FUNCTION public.rpc_create_invitation(
  p_space_id uuid,
  p_role text,
  p_token_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_space public.spaces%ROWTYPE;
  v_active_members integer;
  v_pending_invites integer;
  v_inv public.space_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;
  IF p_role NOT IN ('editor', 'viewer') THEN
    RAISE EXCEPTION 'INVALID_ROLE';
  END IF;

  SELECT * INTO v_space
  FROM public.spaces
  WHERE id = p_space_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF v_space.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  SELECT count(*)::integer INTO v_active_members
  FROM public.space_members
  WHERE space_id = p_space_id AND removed_at IS NULL;

  SELECT count(*)::integer INTO v_pending_invites
  FROM public.space_invitations
  WHERE space_id = p_space_id
    AND revoked_at IS NULL
    AND consumed_at IS NULL
    AND expires_at > now();

  IF (v_active_members + v_pending_invites) >= 20 THEN
    RAISE EXCEPTION 'SPACE_MEMBER_CAPACITY_REACHED';
  END IF;

  INSERT INTO public.space_invitations (
    space_id, role, token_hash, max_uses, created_by, expires_at
  ) VALUES (
    p_space_id, p_role, p_token_hash, 1, v_uid, now() + interval '7 days'
  )
  RETURNING * INTO v_inv;

  RETURN jsonb_build_object(
    'id', v_inv.id,
    'space_id', v_inv.space_id,
    'role', v_inv.role,
    'expires_at', v_inv.expires_at,
    'created_at', v_inv.created_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_rotate_invitation(
  p_space_id uuid,
  p_invitation_id uuid,
  p_new_token_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_space public.spaces%ROWTYPE;
  v_old public.space_invitations%ROWTYPE;
  v_new public.space_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_space FROM public.spaces WHERE id = p_space_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF v_space.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  SELECT * INTO v_old
  FROM public.space_invitations
  WHERE id = p_invitation_id AND space_id = p_space_id
  FOR UPDATE;

  IF NOT FOUND OR v_old.consumed_at IS NOT NULL OR v_old.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'INVITATION_NOT_ACTIVE';
  END IF;

  UPDATE public.space_invitations
    SET revoked_at = now()
    WHERE id = p_invitation_id;

  INSERT INTO public.space_invitations (
    space_id, role, token_hash, max_uses, created_by, expires_at
  ) VALUES (
    p_space_id, v_old.role, p_new_token_hash, 1, v_uid, now() + interval '7 days'
  )
  RETURNING * INTO v_new;

  RETURN jsonb_build_object(
    'id', v_new.id,
    'space_id', v_new.space_id,
    'role', v_new.role,
    'expires_at', v_new.expires_at,
    'created_at', v_new.created_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_revoke_invitation(
  p_space_id uuid,
  p_invitation_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_space public.spaces%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_space FROM public.spaces WHERE id = p_space_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF v_space.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  UPDATE public.space_invitations
    SET revoked_at = now()
    WHERE id = p_invitation_id AND space_id = p_space_id AND revoked_at IS NULL;

  RETURN jsonb_build_object('id', p_invitation_id, 'revoked', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_inspect_invitation(p_token_hash text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_inv public.space_invitations%ROWTYPE;
  v_space public.spaces%ROWTYPE;
  v_existing_role text;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_inv
  FROM public.space_invitations
  WHERE token_hash = p_token_hash;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITATION_INVALID';
  END IF;

  SELECT * INTO v_space
  FROM public.spaces
  WHERE id = v_inv.space_id AND deleted_at IS NULL;

  IF NOT FOUND
     OR v_inv.revoked_at IS NOT NULL
     OR v_inv.expires_at <= now()
     OR v_inv.created_by <> v_space.owner_id
     OR (v_inv.consumed_at IS NOT NULL AND v_inv.consumed_by IS DISTINCT FROM v_uid) THEN
    RAISE EXCEPTION 'INVITATION_INVALID';
  END IF;

  v_existing_role := private.effective_space_role(v_space.id, v_uid);

  RETURN jsonb_build_object(
    'invitation_id', v_inv.id,
    'space_id', v_space.id,
    'space_name', v_space.name,
    'role', v_inv.role,
    'expires_at', v_inv.expires_at,
    'already_member', (v_existing_role IS NOT NULL),
    'existing_role', v_existing_role
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_accept_invitation(
  p_idempotency_key text,
  p_payload_hash text,
  p_token_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_idem private.idempotency_keys%ROWTYPE;
  v_inv public.space_invitations%ROWTYPE;
  v_space public.spaces%ROWTYPE;
  v_active_members integer;
  v_existing_role text;
  v_response jsonb;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_idem
  FROM private.idempotency_keys
  WHERE actor_user_id = v_uid
    AND action = 'accept_invitation'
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

  -- Locate space_id first, then lock space BEFORE invitation (R-01)
  SELECT * INTO v_inv FROM public.space_invitations WHERE token_hash = p_token_hash;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITATION_INVALID';
  END IF;

  SELECT * INTO v_space
  FROM public.spaces
  WHERE id = v_inv.space_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITATION_INVALID';
  END IF;

  SELECT * INTO v_inv
  FROM public.space_invitations
  WHERE id = v_inv.id AND space_id = v_space.id
  FOR UPDATE;

  -- Safe same-recipient retry idempotence
  IF v_inv.consumed_at IS NOT NULL AND v_inv.consumed_by = v_uid THEN
    v_existing_role := private.effective_space_role(v_space.id, v_uid);
    IF v_existing_role IS NOT NULL THEN
      RETURN jsonb_build_object('space_id', v_space.id, 'role', v_existing_role, 'joined', true);
    END IF;
  END IF;

  IF v_inv.revoked_at IS NOT NULL
     OR v_inv.consumed_at IS NOT NULL
     OR v_inv.expires_at <= now()
     OR v_inv.created_by <> v_space.owner_id THEN
    RAISE EXCEPTION 'INVITATION_INVALID';
  END IF;

  -- Existing member CANNOT elevate role or consume token!
  v_existing_role := private.effective_space_role(v_space.id, v_uid);
  IF v_existing_role IS NOT NULL THEN
    RAISE EXCEPTION 'ALREADY_SPACE_MEMBER';
  END IF;

  SELECT count(*)::integer INTO v_active_members
  FROM public.space_members
  WHERE space_id = v_space.id AND removed_at IS NULL;

  IF v_active_members >= 20 THEN
    RAISE EXCEPTION 'SPACE_MEMBER_CAPACITY_REACHED';
  END IF;

  INSERT INTO public.space_members (space_id, user_id, role, joined_at, removed_at)
  VALUES (v_space.id, v_uid, v_inv.role, now(), NULL)
  ON CONFLICT (space_id, user_id) DO UPDATE
    SET role = EXCLUDED.role,
        joined_at = now(),
        removed_at = NULL;

  UPDATE public.space_invitations
    SET consumed_by = v_uid,
        consumed_at = now()
    WHERE id = v_inv.id;

  v_response := jsonb_build_object(
    'space_id', v_space.id,
    'role', v_inv.role,
    'joined', true
  );

  INSERT INTO private.idempotency_keys (
    actor_user_id, action, idempotency_key, space_id, payload_hash, status, response_json, http_status
  ) VALUES (
    v_uid, 'accept_invitation', p_idempotency_key, NULL, p_payload_hash, 'completed', v_response, 200
  );

  RETURN v_response;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_update_member_role(
  p_space_id uuid,
  p_target_user_id uuid,
  p_new_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_space public.spaces%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;
  IF p_new_role NOT IN ('editor', 'viewer') THEN
    RAISE EXCEPTION 'INVALID_ROLE';
  END IF;

  SELECT * INTO v_space FROM public.spaces WHERE id = p_space_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF v_space.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF p_target_user_id = v_space.owner_id THEN RAISE EXCEPTION 'CANNOT_MODIFY_OWNER'; END IF;

  UPDATE public.space_members
    SET role = p_new_role
    WHERE space_id = p_space_id AND user_id = p_target_user_id AND removed_at IS NULL;

  IF NOT FOUND THEN RAISE EXCEPTION 'MEMBER_NOT_FOUND'; END IF;

  IF p_new_role = 'viewer' THEN
    UPDATE private.owner_transfer_requests
      SET revoked_at = now()
      WHERE space_id = p_space_id AND to_user_id = p_target_user_id AND accepted_at IS NULL AND revoked_at IS NULL;
  END IF;

  RETURN jsonb_build_object('user_id', p_target_user_id, 'role', p_new_role);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_remove_member(
  p_space_id uuid,
  p_target_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_space public.spaces%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_space FROM public.spaces WHERE id = p_space_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF v_space.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF p_target_user_id = v_space.owner_id THEN RAISE EXCEPTION 'CANNOT_REMOVE_OWNER'; END IF;

  UPDATE public.space_members
    SET removed_at = now()
    WHERE space_id = p_space_id AND user_id = p_target_user_id AND removed_at IS NULL;

  IF NOT FOUND THEN RAISE EXCEPTION 'MEMBER_NOT_FOUND'; END IF;

  -- Discard pending AI drafts & pending transfers for removed member
  UPDATE private.ai_drafts
    SET status = 'discarded', updated_at = now()
    WHERE space_id = p_space_id AND actor_user_id = p_target_user_id AND status = 'pending';

  UPDATE private.owner_transfer_requests
    SET revoked_at = now()
    WHERE space_id = p_space_id AND to_user_id = p_target_user_id AND accepted_at IS NULL AND revoked_at IS NULL;

  RETURN jsonb_build_object('user_id', p_target_user_id, 'removed', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_leave_space(p_space_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_space public.spaces%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_space FROM public.spaces WHERE id = p_space_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF v_space.owner_id = v_uid THEN
    RAISE EXCEPTION 'OWNER_MUST_TRANSFER_OR_DELETE_FIRST';
  END IF;

  UPDATE public.space_members
    SET removed_at = now()
    WHERE space_id = p_space_id AND user_id = v_uid AND removed_at IS NULL;

  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;

  UPDATE private.ai_drafts
    SET status = 'discarded', updated_at = now()
    WHERE space_id = p_space_id AND actor_user_id = v_uid AND status = 'pending';

  RETURN jsonb_build_object('space_id', p_space_id, 'left', true);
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

CREATE OR REPLACE FUNCTION public.rpc_cancel_ownership_transfer(p_transfer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req private.owner_transfer_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_req FROM private.owner_transfer_requests WHERE id = p_transfer_id FOR UPDATE;
  IF NOT FOUND OR (v_req.from_user_id <> v_uid AND v_req.to_user_id <> v_uid) THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;

  UPDATE private.owner_transfer_requests
    SET revoked_at = now()
    WHERE id = p_transfer_id AND accepted_at IS NULL AND revoked_at IS NULL;

  RETURN jsonb_build_object('id', p_transfer_id, 'cancelled', true);
END;
$$;

-- 12. Atomic AI Free Cooldown & Dispatch Gates (service_role only, DB clock)
CREATE OR REPLACE FUNCTION private.rpc_admit_free_ai_turn(
  p_user_id uuid,
  p_min_interval_ms integer DEFAULT 5000
)
RETURNS TABLE (
  admitted boolean,
  retry_after_ms integer,
  retry_after_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_row private.ai_free_cooldowns%ROWTYPE;
  v_diff_ms integer;
BEGIN
  IF p_min_interval_ms < 5000 THEN
    RAISE EXCEPTION 'INVALID_FREE_INTERVAL';
  END IF;

  INSERT INTO private.ai_free_cooldowns (user_id, next_admission_at, next_dispatch_at, version)
  VALUES (p_user_id, to_timestamp(0), to_timestamp(0), 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row
  FROM private.ai_free_cooldowns
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_now < v_row.next_admission_at THEN
    v_diff_ms := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.next_admission_at - v_now)) * 1000)::integer);
    RETURN QUERY SELECT
      false,
      v_diff_ms,
      GREATEST(1, CEIL(v_diff_ms::numeric / 1000.0)::integer);
    RETURN;
  END IF;

  UPDATE private.ai_free_cooldowns
    SET next_admission_at = v_now + (p_min_interval_ms || ' milliseconds')::interval,
        version = version + 1,
        updated_at = v_now
    WHERE user_id = p_user_id;

  RETURN QUERY SELECT true, 0, 0;
END;
$$;

CREATE OR REPLACE FUNCTION private.rpc_reserve_free_ai_dispatch(
  p_user_id uuid,
  p_min_interval_ms integer DEFAULT 5000,
  p_max_wait_ms integer DEFAULT 55000
)
RETURNS TABLE (
  allowed boolean,
  wait_ms integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_row private.ai_free_cooldowns%ROWTYPE;
  v_scheduled timestamptz;
  v_wait_ms integer;
BEGIN
  INSERT INTO private.ai_free_cooldowns (user_id, next_admission_at, next_dispatch_at, version)
  VALUES (p_user_id, to_timestamp(0), to_timestamp(0), 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row
  FROM private.ai_free_cooldowns
  WHERE user_id = p_user_id
  FOR UPDATE;

  v_scheduled := GREATEST(v_now, v_row.next_dispatch_at);
  v_wait_ms := GREATEST(0, CEIL(EXTRACT(EPOCH FROM (v_scheduled - v_now)) * 1000)::integer);

  IF v_wait_ms > p_max_wait_ms THEN
    RETURN QUERY SELECT false, v_wait_ms;
    RETURN;
  END IF;

  UPDATE private.ai_free_cooldowns
    SET next_dispatch_at = v_scheduled + (p_min_interval_ms || ' milliseconds')::interval,
        updated_at = v_now
    WHERE user_id = p_user_id;

  RETURN QUERY SELECT true, v_wait_ms;
END;
$$;

-- Grant public RPC execution ONLY to authenticated and service_role (never anon)
DO $$
DECLARE
  fn regprocedure;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'rpc_%'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
    END IF;
  END LOOP;

  FOR fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private'
      AND p.proname LIKE 'rpc_%'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
    END IF;
  END LOOP;
END
$$;
