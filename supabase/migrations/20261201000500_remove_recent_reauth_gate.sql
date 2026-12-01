-- Reauthentication is deferred; keep a live, non-revoked session mandatory for
-- every existing RPC that called this function. Owner/role and version checks
-- in those RPCs continue to apply. This confirmation is a UX choice, not proof.
CREATE OR REPLACE FUNCTION private.require_recent_reauth()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,private,auth AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT private.access_session_allowed() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.require_recent_reauth() FROM PUBLIC,anon,authenticated;
