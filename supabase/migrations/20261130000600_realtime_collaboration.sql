-- Private, session-scoped WebSocket notifications. Never broadcast ledger contents.
CREATE OR REPLACE FUNCTION private.realtime_topic_allowed(p_topic text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, private, auth AS $$
DECLARE v_parts text[]; v_space uuid; v_session uuid;
BEGIN
  IF NOT private.access_session_allowed() THEN RETURN false; END IF;
  v_parts := string_to_array(p_topic, ':');
  IF array_length(v_parts, 1) <> 3 OR v_parts[1] <> 'voyara' THEN RETURN false; END IF;
  BEGIN v_space := v_parts[2]::uuid; v_session := v_parts[3]::uuid;
  EXCEPTION WHEN invalid_text_representation THEN RETURN false; END;
  IF v_session::text <> (current_setting('request.jwt.claims', true)::jsonb ->> 'session_id') THEN RETURN false; END IF;
  RETURN private.is_space_member(v_space, auth.uid()) AND EXISTS (
    SELECT 1 FROM private.web_sessions ws
    WHERE ws.auth_session_id = v_session AND ws.user_id = auth.uid()
      AND ws.revoked_at IS NULL AND ws.idle_expires_at > now() AND ws.absolute_expires_at > now()
  );
END $$;
REVOKE ALL ON FUNCTION private.realtime_topic_allowed(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.realtime_topic_allowed(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_authorize_realtime_topic(p_topic text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, private AS $$ SELECT private.realtime_topic_allowed(p_topic) $$;
REVOKE ALL ON FUNCTION public.rpc_authorize_realtime_topic(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_authorize_realtime_topic(text) TO authenticated;

DO $$ BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS voyara_private_receive ON realtime.messages';
    EXECUTE $policy$CREATE POLICY voyara_private_receive ON realtime.messages FOR SELECT TO authenticated
      USING (public.rpc_authorize_realtime_topic(realtime.topic()))$policy$;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION private.publish_space_event(
  p_space uuid, p_resource text, p_id uuid, p_version integer, p_operation text,
  p_removed_user uuid DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, private, auth AS $$
DECLARE v_session uuid; v_payload jsonb;
BEGIN
  -- The isolated SQL test database intentionally has no Realtime service.
  IF to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NULL THEN RETURN; END IF;
  v_payload := jsonb_build_object('space_id', p_space, 'resource', p_resource,
    'resource_id', p_id, 'version', p_version, 'operation', p_operation);
  FOR v_session IN
    SELECT DISTINCT ws.auth_session_id
    FROM private.web_sessions ws
    JOIN auth.sessions aus ON aus.id = ws.auth_session_id AND aus.user_id = ws.user_id
    JOIN auth.users u ON u.id = ws.user_id AND u.deleted_at IS NULL
    LEFT JOIN private.account_security sec ON sec.user_id = ws.user_id
    WHERE ws.revoked_at IS NULL AND ws.idle_expires_at > now() AND ws.absolute_expires_at > now()
      AND (aus.not_after IS NULL OR aus.not_after > now())
      AND NOT EXISTS (SELECT 1 FROM private.revoked_auth_sessions r WHERE r.auth_session_id = ws.auth_session_id)
      AND NOT COALESCE(sec.recovery_in_progress, false)
      AND (sec.tokens_revoked_before IS NULL OR ws.auth_time >= sec.tokens_revoked_before)
      AND (ws.aal = 'aal2' OR (NOT COALESCE(sec.mfa_required, false) AND NOT EXISTS (
        SELECT 1 FROM auth.mfa_factors mf WHERE mf.user_id = ws.user_id AND mf.status::text = 'verified')))
      AND (ws.user_id = p_removed_user OR EXISTS (
        SELECT 1 FROM public.space_members sm WHERE sm.space_id = p_space
          AND sm.user_id = ws.user_id AND sm.removed_at IS NULL))
  LOOP
    BEGIN
      PERFORM realtime.send(v_payload, 'space_changed', 'voyara:' || p_space::text || ':' || v_session::text, true);
    EXCEPTION WHEN OTHERS THEN
      -- Notifications are hints; a broker failure must not roll back a financial transaction.
      RAISE WARNING 'VOYARA_REALTIME_SEND_FAILED';
    END;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION private.publish_space_event(uuid,text,uuid,integer,text,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.notify_space_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, private AS $$
DECLARE v_row jsonb; v_space uuid; v_id uuid; v_removed uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN v_row := to_jsonb(OLD); ELSE v_row := to_jsonb(NEW); END IF;
  v_space := CASE WHEN TG_TABLE_NAME = 'spaces' THEN (v_row->>'id')::uuid ELSE (v_row->>'space_id')::uuid END;
  v_id := CASE WHEN TG_TABLE_NAME = 'space_members' THEN (v_row->>'user_id')::uuid ELSE (v_row->>'id')::uuid END;
  IF TG_TABLE_NAME = 'space_members' AND (TG_OP = 'DELETE' OR v_row->>'removed_at' IS NOT NULL) THEN
    v_removed := (v_row->>'user_id')::uuid;
  END IF;
  PERFORM private.publish_space_event(v_space, TG_TABLE_NAME, v_id, COALESCE((v_row->>'version')::integer, 0), TG_OP, v_removed);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.notify_space_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER voyara_expenses_changed AFTER INSERT OR UPDATE OR DELETE ON public.expenses
FOR EACH ROW EXECUTE FUNCTION private.notify_space_change();
CREATE TRIGGER voyara_spaces_changed AFTER UPDATE ON public.spaces
FOR EACH ROW EXECUTE FUNCTION private.notify_space_change();
CREATE TRIGGER voyara_members_changed AFTER INSERT OR UPDATE OR DELETE ON public.space_members
FOR EACH ROW EXECUTE FUNCTION private.notify_space_change();

CREATE TABLE private.space_presence (
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  session_hash text NOT NULL REFERENCES private.web_sessions(session_hash) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id),
  editing_expense_id uuid,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (space_id, session_hash)
);
CREATE INDEX space_presence_expiry ON private.space_presence(last_seen_at);
REVOKE ALL ON private.space_presence FROM PUBLIC, anon, authenticated;
