-- Secrets are application-encrypted envelopes inside Vault, never plaintext here.
CREATE TABLE IF NOT EXISTS private.ai_provider_profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 label text NOT NULL CHECK (length(label) BETWEEN 1 AND 64),
 base_url text NOT NULL,
 model_id text NOT NULL,
 vault_secret_id uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(space_id,label)
);
ALTER TABLE private.ai_provider_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.ai_provider_profiles FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION private.destroy_ai_profile_secret() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN PERFORM private.vault_delete_secret(OLD.vault_secret_id); RETURN OLD; END; $$;
REVOKE ALL ON FUNCTION private.destroy_ai_profile_secret() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER ai_profile_secret_cleanup AFTER DELETE ON private.ai_provider_profiles FOR EACH ROW EXECUTE FUNCTION private.destroy_ai_profile_secret();
CREATE OR REPLACE FUNCTION private.reset_ai_profiles_on_owner_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN IF OLD.owner_id IS DISTINCT FROM NEW.owner_id THEN DELETE FROM private.ai_provider_profiles WHERE space_id=NEW.id; END IF; RETURN NEW; END; $$;
REVOKE ALL ON FUNCTION private.reset_ai_profiles_on_owner_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER ai_profiles_owner_change AFTER UPDATE OF owner_id ON public.spaces FOR EACH ROW EXECUTE FUNCTION private.reset_ai_profiles_on_owner_change();
ALTER TABLE public.ai_messages ADD COLUMN IF NOT EXISTS provider_reasoning text CHECK (length(provider_reasoning)<=16000);

ALTER TABLE public.space_ai_settings ADD COLUMN IF NOT EXISTS active_profile_id uuid REFERENCES private.ai_provider_profiles(id) ON DELETE SET NULL;

ALTER TABLE public.space_ai_settings ALTER COLUMN auto_execute SET DEFAULT true;
