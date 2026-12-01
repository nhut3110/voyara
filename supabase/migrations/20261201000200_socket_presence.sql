-- Presence is scoped to a space and separately authorized from broadcast.
CREATE OR REPLACE FUNCTION public.rpc_authorize_presence_topic(p_topic text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, private AS $$
DECLARE parts text[]; sid text;
BEGIN
  parts := string_to_array(p_topic, ':');
  IF array_length(parts,1) <> 2 OR parts[1] <> 'voyara-presence' THEN RETURN false; END IF;
  sid := current_setting('request.jwt.claims', true)::jsonb ->> 'session_id';
  IF sid IS NULL THEN RETURN false; END IF;
  RETURN private.realtime_topic_allowed('voyara:' || parts[2] || ':' || sid);
END $$;
REVOKE ALL ON FUNCTION public.rpc_authorize_presence_topic(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_authorize_presence_topic(text) TO authenticated;
DO $$ BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS voyara_presence_receive ON realtime.messages';
    EXECUTE $policy$CREATE POLICY voyara_presence_receive ON realtime.messages FOR SELECT TO authenticated USING (extension = 'presence' AND public.rpc_authorize_presence_topic(realtime.topic()))$policy$;
    EXECUTE 'DROP POLICY IF EXISTS voyara_presence_write ON realtime.messages';
    EXECUTE $policy$CREATE POLICY voyara_presence_write ON realtime.messages FOR INSERT TO authenticated WITH CHECK (extension = 'presence' AND public.rpc_authorize_presence_topic(realtime.topic()))$policy$;
  END IF;
END $$;
