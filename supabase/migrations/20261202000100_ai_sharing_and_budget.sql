ALTER TABLE public.space_ai_settings
  ADD COLUMN allow_viewers boolean NOT NULL DEFAULT false,
  ADD COLUMN quota_daily_turns integer CHECK (quota_daily_turns IS NULL OR quota_daily_turns BETWEEN 1 AND 100000);
UPDATE public.space_ai_settings SET quota_daily_turns=daily_turn_limit WHERE quota_enabled;
ALTER TABLE public.space_ai_settings DROP CONSTRAINT IF EXISTS space_ai_settings_quota_daily_tokens_check;
ALTER TABLE public.space_ai_settings ADD CONSTRAINT space_ai_settings_quota_daily_tokens_check CHECK (quota_daily_tokens IS NULL OR quota_daily_tokens BETWEEN 1 AND 5000000);
ALTER TABLE private.ai_jobs ADD COLUMN pending_tokens integer NOT NULL DEFAULT 0 CHECK (pending_tokens >= 0);
-- Preserve reservations made by the preceding worker during rollout.
UPDATE private.ai_jobs SET pending_tokens=4000 WHERE quota_reserved;

-- Extend the existing ownership-transfer cleanup to revoke the newly added sharing flag.
CREATE OR REPLACE FUNCTION private.reset_ai_profiles_on_owner_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.owner_id IS DISTINCT FROM NEW.owner_id THEN
    DELETE FROM private.ai_provider_profiles WHERE space_id=NEW.id;
    UPDATE public.space_ai_settings SET allow_viewers=false WHERE space_id=NEW.id;
  END IF;
  RETURN NEW;
END $$;
