-- Voyara v1 Migration 01: Private security schema, session/MFA assurance, Vault boundary, and catalogs

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'supabase_vault') THEN
    CREATE EXTENSION IF NOT EXISTS supabase_vault CASCADE;
  END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON SCHEMA private FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA private FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT USAGE ON SCHEMA private TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'vault') THEN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON SCHEMA vault FROM anon;
      REVOKE ALL ON ALL TABLES IN SCHEMA vault FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE ALL ON SCHEMA vault FROM authenticated;
      REVOKE ALL ON ALL TABLES IN SCHEMA vault FROM authenticated;
    END IF;
  END IF;
END
$$;

-- Fallback encrypted secret store inside private when local Postgres lacks supabase_vault,
-- while preferring vault.create_secret / vault.decrypted_secrets whenever available.
CREATE TABLE IF NOT EXISTS private.fallback_vault_secrets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  secret text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION private.vault_store_secret(
  p_secret text,
  p_name text DEFAULT 'voyara_secret'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private, public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_secret IS NULL OR length(p_secret) = 0 THEN
    RAISE EXCEPTION 'VAULT_EMPTY_SECRET';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'vault' AND p.proname = 'create_secret'
  ) THEN
    EXECUTE 'SELECT vault.create_secret($1, $2)' INTO v_id USING p_secret, p_name;
    RETURN v_id;
  ELSE
    INSERT INTO private.fallback_vault_secrets (name, secret)
    VALUES (p_name, p_secret)
    RETURNING id INTO v_id;
    RETURN v_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.vault_read_secret(p_secret_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private, public
AS $$
DECLARE
  v_secret text;
BEGIN
  IF p_secret_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'vault' AND c.relname = 'decrypted_secrets'
  ) THEN
    EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE id = $1'
      INTO v_secret
      USING p_secret_id;
    IF v_secret IS NOT NULL THEN
      RETURN v_secret;
    END IF;
  END IF;

  SELECT secret INTO v_secret
  FROM private.fallback_vault_secrets
  WHERE id = p_secret_id;

  RETURN v_secret;
END;
$$;

CREATE OR REPLACE FUNCTION private.vault_delete_secret(p_secret_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private, public
AS $$
BEGIN
  IF p_secret_id IS NULL THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'vault' AND c.relname = 'secrets'
  ) THEN
    EXECUTE 'DELETE FROM vault.secrets WHERE id = $1' USING p_secret_id;
  END IF;

  DELETE FROM private.fallback_vault_secrets WHERE id = p_secret_id;
END;
$$;

REVOKE ALL ON FUNCTION private.vault_store_secret(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.vault_read_secret(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.vault_delete_secret(uuid) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION private.vault_store_secret(text, text) TO service_role;
    GRANT EXECUTE ON FUNCTION private.vault_read_secret(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION private.vault_delete_secret(uuid) TO service_role;
  END IF;
END
$$;

-- Core private security & session tables
CREATE TABLE IF NOT EXISTS private.account_security (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  mfa_required boolean NOT NULL DEFAULT false,
  recovery_in_progress boolean NOT NULL DEFAULT false,
  recovery_operation_id uuid,
  factor_state_version integer NOT NULL DEFAULT 1,
  tokens_revoked_before timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS private.revoked_auth_sessions (
  auth_session_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  revoked_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_revoked_auth_sessions_user ON private.revoked_auth_sessions(user_id);

CREATE TABLE IF NOT EXISTS private.web_sessions (
  session_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  auth_session_id uuid,
  ciphertext_tokens text NOT NULL,
  encryption_key_version text NOT NULL,
  csrf_hash text NOT NULL,
  auth_time timestamptz NOT NULL DEFAULT now(),
  reauth_verified_at timestamptz,
  aal text NOT NULL DEFAULT 'aal1' CHECK (aal IN ('aal1', 'aal2')),
  recovery_scoped boolean NOT NULL DEFAULT false,
  idle_expires_at timestamptz NOT NULL,
  absolute_expires_at timestamptz NOT NULL,
  refresh_lease_until timestamptz,
  refresh_lease_owner text,
  revoked_at timestamptz,
  user_agent_label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_web_sessions_user_active
  ON private.web_sessions(user_id, created_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS private.oauth_contexts (
  state_hash text PRIMARY KEY,
  encrypted_verifier text NOT NULL,
  encryption_key_version text NOT NULL,
  browser_nonce_hash text NOT NULL,
  session_hash text,
  intent text NOT NULL CHECK (intent IN ('sign_in', 'reauth')),
  expected_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  expected_provider_sub text,
  return_path text NOT NULL DEFAULT '/spaces',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);

CREATE TABLE IF NOT EXISTS private.mfa_recovery_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  pepper_version text NOT NULL,
  generation_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  UNIQUE (user_id, code_hash)
);

CREATE TABLE IF NOT EXISTS private.idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  idempotency_key text NOT NULL,
  space_id uuid,
  payload_hash text NOT NULL,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('in_progress', 'completed')),
  response_json jsonb,
  http_status integer NOT NULL DEFAULT 200,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_idempotency_actor_action_space_key
  ON private.idempotency_keys (
    actor_user_id,
    action,
    COALESCE(space_id, '00000000-0000-0000-0000-000000000000'::uuid),
    idempotency_key
  );

CREATE TABLE IF NOT EXISTS private.invite_contexts (
  handle_hash text PRIMARY KEY,
  encrypted_token text NOT NULL,
  encryption_key_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);

CREATE TABLE IF NOT EXISTS private.rate_limits (
  bucket_key text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  hit_count integer NOT NULL DEFAULT 1,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS private.security_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid,
  space_id uuid,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  version integer,
  outcome text NOT NULL,
  request_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_security_events_space_created
  ON private.security_events(space_id, created_at DESC);

CREATE TABLE IF NOT EXISTS private.user_space_quotas (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Trusted direct-JWT & RLS session/MFA assurance helper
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

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION private.access_session_allowed() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION private.access_session_allowed() TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION private.access_session_allowed() TO service_role;
  END IF;
END
$$;

-- Catalogs: ISO 4217 currencies & 44 Voyara categories
CREATE TABLE IF NOT EXISTS public.currency_catalog (
  code char(3) PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$'),
  numeric_code char(3) NOT NULL CHECK (numeric_code ~ '^[0-9]{3}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  minor_units smallint CHECK (
    (selectable = false AND minor_units IS NULL)
    OR (minor_units BETWEEN 0 AND 6)
  ),
  selectable boolean NOT NULL DEFAULT true,
  excluded_reason text,
  catalog_version text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.categories (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9-]+$' AND char_length(slug) BETWEEN 1 AND 80),
  label_vi text NOT NULL CHECK (char_length(label_vi) BETWEEN 1 AND 120),
  label_en text NOT NULL CHECK (char_length(label_en) BETWEEN 1 AND 120),
  icon_name text NOT NULL CHECK (char_length(icon_name) BETWEEN 1 AND 80),
  color_token text NOT NULL CHECK (char_length(color_token) BETWEEN 1 AND 40),
  category_group text NOT NULL CHECK (char_length(category_group) BETWEEN 1 AND 40),
  aliases text[] NOT NULL DEFAULT '{}'::text[],
  sort_order integer NOT NULL,
  active boolean NOT NULL DEFAULT true,
  catalog_version text NOT NULL DEFAULT '0.1.0'
);

ALTER TABLE public.currency_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.currency_catalog FORCE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS currency_catalog_read ON public.currency_catalog;
CREATE POLICY currency_catalog_read ON public.currency_catalog
  FOR SELECT USING (true);

DROP POLICY IF EXISTS categories_read ON public.categories;
CREATE POLICY categories_read ON public.categories
  FOR SELECT USING (true);

-- Distributed rate limit RPC (service_role only)
CREATE OR REPLACE FUNCTION private.consume_rate_limit(
  p_bucket_key text,
  p_max_hits integer,
  p_window_seconds integer
)
RETURNS TABLE (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_row private.rate_limits%ROWTYPE;
  v_new_expires timestamptz := v_now + make_interval(secs => p_window_seconds);
BEGIN
  INSERT INTO private.rate_limits (bucket_key, window_started_at, hit_count, expires_at)
  VALUES (p_bucket_key, v_now, 1, v_new_expires)
  ON CONFLICT (bucket_key) DO UPDATE
    SET window_started_at = CASE
          WHEN private.rate_limits.expires_at <= v_now THEN v_now
          ELSE private.rate_limits.window_started_at
        END,
        hit_count = CASE
          WHEN private.rate_limits.expires_at <= v_now THEN 1
          WHEN private.rate_limits.hit_count < p_max_hits THEN private.rate_limits.hit_count + 1
          ELSE private.rate_limits.hit_count + 1
        END,
        expires_at = CASE
          WHEN private.rate_limits.expires_at <= v_now THEN v_new_expires
          ELSE private.rate_limits.expires_at
        END
  RETURNING * INTO v_row;

  IF v_row.hit_count <= p_max_hits THEN
    RETURN QUERY SELECT
      true,
      GREATEST(0, p_max_hits - v_row.hit_count),
      0;
  ELSE
    RETURN QUERY SELECT
      false,
      0,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.expires_at - v_now)))::integer);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.consume_rate_limit(text, integer, integer) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION private.consume_rate_limit(text, integer, integer) TO service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA private TO service_role;
  END IF;
END
$$;
