ALTER TABLE public.space_ai_settings
  ADD COLUMN IF NOT EXISTS quota_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS quota_daily_tokens integer CHECK (quota_daily_tokens IS NULL OR quota_daily_tokens BETWEEN 1000 AND 5000000);
