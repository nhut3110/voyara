-- URLs are server-managed connection data, not owner-readable tenant data.
-- All application access to this table already uses the server-only PG connection.
REVOKE SELECT ON public.space_ai_settings FROM PUBLIC, anon, authenticated;
-- Clear previous explicit column grants too, should a deployment have added any.
DO $$ DECLARE columns text; BEGIN
 SELECT string_agg(quote_ident(attname),',') INTO columns FROM pg_attribute
 WHERE attrelid='public.space_ai_settings'::regclass AND attnum>0 AND NOT attisdropped;
 EXECUTE 'REVOKE SELECT ('||columns||') ON public.space_ai_settings FROM PUBLIC, anon, authenticated';
END $$;
