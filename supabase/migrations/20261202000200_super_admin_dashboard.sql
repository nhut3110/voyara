ALTER TABLE private.web_sessions ADD COLUMN admin_unlocked_until timestamptz;
ALTER TABLE private.web_sessions ADD COLUMN admin_pin_version timestamptz;
CREATE TABLE private.admin_user_bans (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  banned_at timestamptz NOT NULL DEFAULT now(),
  reason varchar(200) NOT NULL
);
CREATE TABLE private.admin_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid,
  target_id uuid,
  action varchar(48) NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('success','denied')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_events_created ON private.admin_audit_events(created_at DESC);
ALTER TABLE private.admin_user_bans ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.admin_audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.admin_user_bans, private.admin_audit_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE private.admin_audit_events_id_seq FROM PUBLIC, anon, authenticated;
-- Keep the function OID so every existing RPC/RLS/storage/realtime caller is protected.
DO $migration$
DECLARE definition text;
BEGIN
  SELECT pg_get_functiondef('private.access_session_allowed()'::regprocedure) INTO definition;
  definition := regexp_replace(definition, 'BEGIN', E'BEGIN\n  IF EXISTS (SELECT 1 FROM private.admin_user_bans WHERE user_id = auth.uid()) THEN RETURN false; END IF;');
  EXECUTE definition;
END
$migration$;
-- Prevent accidental self-ban even in maintenance SQL; no configurable admin role exists.
ALTER TABLE private.admin_user_bans ADD CONSTRAINT super_admin_cannot_be_banned
  CHECK (user_id <> '71ac9c71-1e2a-4f03-8793-c05a3510ae8d'::uuid);
CREATE FUNCTION private.cleanup_admin_audit() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM private.admin_audit_events WHERE created_at < now() - interval '3 days';
$$;
REVOKE ALL ON FUNCTION private.cleanup_admin_audit() FROM PUBLIC, anon, authenticated;
-- Cloudflare's existing minute scheduler also runs this cleanup, so pg_cron is optional.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('voyara-admin-log-retention', '17 * * * *', 'SELECT private.cleanup_admin_audit()');
  END IF;
END $$;
