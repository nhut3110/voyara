-- Voyara v1 Migration 02: Tenant, Ledger, FX, Media, AI, and Google Sheets tables + constraints

-- 1. Profiles (Google-only v1: Auth UUID canonical, no username/email/password columns)
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80),
  locale text NOT NULL DEFAULT 'vi-VN' CHECK (char_length(btrim(locale)) BETWEEN 2 AND 20),
  onboarding_complete boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Spaces & configuration
CREATE TABLE IF NOT EXISTS public.spaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  start_date date NOT NULL,
  end_date date NOT NULL,
  timezone text NOT NULL CHECK (char_length(btrim(timezone)) BETWEEN 1 AND 100),
  home_currency_code char(3) NOT NULL REFERENCES public.currency_catalog(code),
  home_currency_scale smallint NOT NULL CHECK (home_currency_scale BETWEEN 0 AND 6),
  default_currency_code char(3) NOT NULL REFERENCES public.currency_catalog(code),
  budget_home_minor numeric(20, 0) CHECK (
    budget_home_minor IS NULL
    OR (budget_home_minor > 0 AND budget_home_minor <= 1000000000000000)
  ),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  cover_attachment_id uuid,
  ledger_started_at timestamptz,
  export_sequence bigint NOT NULL DEFAULT 0 CHECK (export_sequence >= 0),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT chk_space_dates CHECK (
    start_date <= end_date AND (end_date - start_date) <= 365
  ),
  UNIQUE (id, home_currency_code, home_currency_scale)
);
CREATE INDEX IF NOT EXISTS idx_spaces_owner_active
  ON public.spaces(owner_id)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.space_currencies (
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  currency_code char(3) NOT NULL REFERENCES public.currency_catalog(code),
  is_trip_currency boolean NOT NULL DEFAULT false,
  used_in_ledger boolean NOT NULL DEFAULT false,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (space_id, currency_code)
);

CREATE TABLE IF NOT EXISTS public.space_destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  city_label text CHECK (city_label IS NULL OR char_length(btrim(city_label)) <= 120),
  sort_order smallint NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_space_destinations_space
  ON public.space_destinations(space_id, sort_order);

CREATE TABLE IF NOT EXISTS public.space_members (
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('editor', 'viewer')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  PRIMARY KEY (space_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_space_members_user_active
  ON public.space_members(user_id, space_id)
  WHERE removed_at IS NULL;

CREATE TABLE IF NOT EXISTS public.space_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('editor', 'viewer')),
  token_hash text NOT NULL UNIQUE,
  max_uses integer NOT NULL DEFAULT 1 CHECK (max_uses = 1),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_by uuid REFERENCES auth.users(id),
  consumed_at timestamptz,
  revoked_at timestamptz,
  UNIQUE (space_id, id)
);
CREATE INDEX IF NOT EXISTS idx_space_invitations_space_created
  ON public.space_invitations(space_id, created_at DESC);

CREATE TABLE IF NOT EXISTS private.owner_transfer_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  from_user_id uuid NOT NULL REFERENCES auth.users(id),
  to_user_id uuid NOT NULL REFERENCES auth.users(id),
  expected_space_version integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  CHECK (from_user_id <> to_user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pending_transfer_per_space
  ON private.owner_transfer_requests(space_id)
  WHERE accepted_at IS NULL AND revoked_at IS NULL;

-- 3. Attachments (Private Media)
CREATE TABLE IF NOT EXISTS public.attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  expense_id uuid,
  purpose text NOT NULL CHECK (purpose IN ('expense_memory', 'space_cover')),
  uploader_id uuid NOT NULL REFERENCES auth.users(id),
  quarantine_key text,
  object_key text,
  thumb_key text,
  mime_type text CHECK (mime_type IS NULL OR mime_type IN ('image/webp', 'image/jpeg', 'image/png')),
  byte_size bigint NOT NULL DEFAULT 0 CHECK (byte_size >= 0 AND byte_size <= 3145728),
  reserved_bytes bigint NOT NULL DEFAULT 3145728 CHECK (reserved_bytes >= 0),
  width integer CHECK (width IS NULL OR (width > 0 AND width <= 10000)),
  height integer CHECK (height IS NULL OR (height > 0 AND height <= 10000)),
  sha256_hex text,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'processing', 'ready', 'failed', 'deleted')),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (space_id, id)
);
CREATE INDEX IF NOT EXISTS idx_attachments_space_state
  ON public.attachments(space_id, state)
  WHERE deleted_at IS NULL;

-- Same-space composite FK for space cover
ALTER TABLE public.spaces
  DROP CONSTRAINT IF EXISTS fk_spaces_cover_same_space;
ALTER TABLE public.spaces
  ADD CONSTRAINT fk_spaces_cover_same_space
  FOREIGN KEY (id, cover_attachment_id)
  REFERENCES public.attachments(space_id, id);

-- 4. FX Snapshots & Scoped Grants
CREATE TABLE IF NOT EXISTS public.fx_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (char_length(provider) BETWEEN 1 AND 60),
  base_code char(3) NOT NULL REFERENCES public.currency_catalog(code),
  quote_code char(3) NOT NULL REFERENCES public.currency_catalog(code),
  requested_date date,
  observed_date date NOT NULL,
  rate numeric(38, 18) NOT NULL CHECK (rate > 0 AND rate <= 1000000000000),
  fetched_at timestamptz NOT NULL DEFAULT now(),
  provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
  CHECK (base_code <> quote_code),
  CHECK (requested_date IS NULL OR observed_date <= requested_date)
);
CREATE INDEX IF NOT EXISTS idx_fx_snapshots_lookup
  ON public.fx_snapshots(provider, base_code, quote_code, requested_date, fetched_at DESC);

CREATE TABLE IF NOT EXISTS private.fx_quote_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id uuid NOT NULL REFERENCES public.fx_snapshots(id) ON DELETE RESTRICT,
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  requested_for_expense_date date NOT NULL,
  stale_acceptance_required boolean NOT NULL DEFAULT false,
  observed_lag_hours integer NOT NULL DEFAULT 0 CHECK (observed_lag_hours >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fx_quote_grants_space
  ON private.fx_quote_grants(space_id, expires_at DESC);

-- 5. Expenses & Append-only Revisions
CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL,
  category_slug text NOT NULL REFERENCES public.categories(slug),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  note text CHECK (note IS NULL OR char_length(note) <= 2000),
  expense_date date NOT NULL,
  expense_stage text NOT NULL CHECK (expense_stage IN ('preparation', 'during_trip', 'after_trip')),
  stage_date_mismatch_acknowledged boolean NOT NULL DEFAULT false,
  payer_kind text NOT NULL CHECK (payer_kind IN ('member', 'external')),
  payer_user_id uuid REFERENCES auth.users(id),
  payer_name text,
  payer_name_normalized text,
  payer_display_name_snapshot text NOT NULL CHECK (char_length(btrim(payer_display_name_snapshot)) BETWEEN 1 AND 80),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  foreign_currency_code char(3) NOT NULL REFERENCES public.currency_catalog(code),
  foreign_currency_scale smallint NOT NULL CHECK (foreign_currency_scale BETWEEN 0 AND 6),
  home_currency_code char(3) NOT NULL REFERENCES public.currency_catalog(code),
  home_currency_scale smallint NOT NULL CHECK (home_currency_scale BETWEEN 0 AND 6),
  amount_foreign_minor numeric(20, 0) NOT NULL CHECK (
    amount_foreign_minor > 0 AND amount_foreign_minor <= 1000000000000000
  ),
  amount_home_minor numeric(20, 0) NOT NULL CHECK (
    amount_home_minor > 0 AND amount_home_minor <= 1000000000000000
  ),
  fx_mode text NOT NULL CHECK (fx_mode IN ('home_paid', 'manual_rate', 'api_quote', 'identity')),
  rate_home_per_foreign numeric(38, 18) NOT NULL CHECK (
    rate_home_per_foreign > 0 AND rate_home_per_foreign <= 1000000000000
  ),
  fx_snapshot_id uuid REFERENCES public.fx_snapshots(id),
  fx_observed_date date,
  fx_provider text,
  attachment_id uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (space_id, id),
  CONSTRAINT fk_expenses_space_home
    FOREIGN KEY (space_id, home_currency_code, home_currency_scale)
    REFERENCES public.spaces(id, home_currency_code, home_currency_scale)
    ON DELETE CASCADE,
  CONSTRAINT fk_expenses_attachment_same_space
    FOREIGN KEY (space_id, attachment_id)
    REFERENCES public.attachments(space_id, id),
  CONSTRAINT chk_expense_payer_mode CHECK (
    (
      payer_kind = 'member'
      AND payer_user_id IS NOT NULL
      AND payer_name IS NULL
      AND payer_name_normalized IS NULL
    )
    OR (
      payer_kind = 'external'
      AND payer_user_id IS NULL
      AND payer_name IS NOT NULL
      AND char_length(btrim(payer_name)) BETWEEN 1 AND 80
      AND payer_name !~ '[\r\n\t]'
      AND payer_name_normalized IS NOT NULL
      AND char_length(payer_name_normalized) >= 1
    )
  ),
  CONSTRAINT chk_expense_fx_mode_invariants CHECK (
    (
      fx_mode = 'identity'
      AND foreign_currency_code = home_currency_code
      AND foreign_currency_scale = home_currency_scale
      AND amount_foreign_minor = amount_home_minor
      AND rate_home_per_foreign = 1
      AND fx_snapshot_id IS NULL
      AND fx_observed_date IS NULL
      AND fx_provider IS NULL
    )
    OR (
      fx_mode IN ('home_paid', 'manual_rate')
      AND foreign_currency_code <> home_currency_code
      AND fx_snapshot_id IS NULL
      AND fx_observed_date IS NULL
      AND fx_provider IS NULL
    )
    OR (
      fx_mode = 'api_quote'
      AND foreign_currency_code <> home_currency_code
      AND fx_snapshot_id IS NOT NULL
      AND fx_observed_date IS NOT NULL
      AND fx_provider IS NOT NULL
    )
  )
);

ALTER TABLE public.attachments
  DROP CONSTRAINT IF EXISTS fk_attachments_expense_same_space;
ALTER TABLE public.attachments
  ADD CONSTRAINT fk_attachments_expense_same_space
  FOREIGN KEY (space_id, expense_id)
  REFERENCES public.expenses(space_id, id)
  ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_expenses_space_date
  ON public.expenses(space_id, expense_date DESC, id DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_expenses_space_stage_date
  ON public.expenses(space_id, expense_stage, expense_date DESC, id DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_expenses_space_category_date
  ON public.expenses(space_id, category_slug, expense_date DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_expenses_space_member_payer
  ON public.expenses(space_id, payer_kind, payer_user_id, expense_date DESC)
  WHERE deleted_at IS NULL AND payer_kind = 'member';

CREATE INDEX IF NOT EXISTS idx_expenses_space_external_payer
  ON public.expenses(space_id, payer_name_normalized, expense_date DESC)
  WHERE deleted_at IS NULL AND payer_kind = 'external';

CREATE TABLE IF NOT EXISTS private.expense_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  expense_id uuid NOT NULL,
  version integer NOT NULL,
  actor_user_id uuid NOT NULL,
  operation text NOT NULL CHECK (operation IN ('create', 'update', 'delete', 'restore')),
  before_snapshot jsonb,
  after_snapshot jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (space_id, expense_id) REFERENCES public.expenses(space_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_expense_revisions_expense
  ON private.expense_revisions(space_id, expense_id, version DESC);

-- 6. AI Settings, Vault Credential References, Private Conversations & Drafts
CREATE TABLE IF NOT EXISTS public.space_ai_settings (
  space_id uuid PRIMARY KEY REFERENCES public.spaces(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'inherit' CHECK (mode IN ('inherit', 'custom', 'disabled')),
  provider_registry_id text,
  base_url text,
  selected_model_id text CHECK (selected_model_id IS NULL OR char_length(selected_model_id) <= 200),
  allow_editors boolean NOT NULL DEFAULT false,
  daily_turn_limit integer NOT NULL DEFAULT 100 CHECK (daily_turn_limit BETWEEN 1 AND 100),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  last_tested_at timestamptz,
  key_present boolean NOT NULL DEFAULT false,
  credential_version integer NOT NULL DEFAULT 0 CHECK (credential_version >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS private.ai_credentials (
  space_id uuid PRIMARY KEY REFERENCES public.spaces(id) ON DELETE CASCADE,
  vault_secret_id uuid NOT NULL,
  credential_version integer NOT NULL DEFAULT 1 CHECK (credential_version >= 1),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  rotated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS private.ai_connection_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_registry_id text NOT NULL,
  canonical_base_url text NOT NULL,
  model_id text NOT NULL,
  key_fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS private.ai_provider_consents (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  provider_origin text NOT NULL,
  consent_version text NOT NULL DEFAULT 'v1',
  consented_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, space_id, provider_origin)
);

CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Trợ lý chi tiêu' CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  selected_attachment_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  deleted_at timestamptz,
  UNIQUE (space_id, user_id, id)
);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_actor
  ON public.ai_conversations(space_id, user_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.ai_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL,
  space_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system_notice')),
  safe_text text NOT NULL CHECK (char_length(safe_text) <= 8000),
  draft_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  model_id text,
  request_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (space_id, user_id, conversation_id)
    REFERENCES public.ai_conversations(space_id, user_id, id)
    ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_ai_messages_conv
  ON public.ai_messages(conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS private.ai_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id uuid,
  draft_kind text NOT NULL CHECK (draft_kind IN ('create', 'update', 'delete')),
  target_expense_id uuid,
  target_expected_version integer,
  proposal_json jsonb NOT NULL,
  missing_fields text[] NOT NULL DEFAULT '{}'::text[],
  attachment_id uuid,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'committed', 'discarded')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  committed_expense_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);
CREATE INDEX IF NOT EXISTS idx_ai_drafts_actor
  ON private.ai_drafts(space_id, actor_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS private.ai_usage_buckets (
  bucket_key text PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('platform_default', 'space_custom')),
  scope text NOT NULL CHECK (scope IN ('account', 'user_space', 'space', 'platform')),
  space_id uuid REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_day date NOT NULL,
  in_flight_turns integer NOT NULL DEFAULT 0 CHECK (in_flight_turns >= 0),
  turns_used integer NOT NULL DEFAULT 0 CHECK (turns_used >= 0),
  tokens_reserved bigint NOT NULL DEFAULT 0 CHECK (tokens_reserved >= 0),
  tokens_used bigint NOT NULL DEFAULT 0 CHECK (tokens_used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS private.ai_free_cooldowns (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  next_admission_at timestamptz NOT NULL DEFAULT to_timestamp(0),
  next_dispatch_at timestamptz NOT NULL DEFAULT to_timestamp(0),
  version bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. CSV Export Jobs (reauthorized private download)
CREATE TABLE IF NOT EXISTS private.csv_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  include_notes boolean NOT NULL DEFAULT false,
  include_bom boolean NOT NULL DEFAULT true,
  filter_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  row_count integer NOT NULL DEFAULT 0,
  csv_body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes')
);

-- 8. Optional Google Sheets One-Way Projection (Private Schema Only)
CREATE TABLE IF NOT EXISTS private.google_sheet_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  exporting_owner_id uuid NOT NULL REFERENCES auth.users(id),
  google_sub text NOT NULL,
  google_email_masked text,
  spreadsheet_id text,
  spreadsheet_title text,
  spreadsheet_url text,
  managed_sheet_ids jsonb NOT NULL DEFAULT '{}'::jsonb,
  generation integer NOT NULL DEFAULT 1 CHECK (generation >= 1),
  state text NOT NULL DEFAULT 'disabled' CHECK (
    state IN (
      'disabled',
      'connecting',
      'backfilling',
      'syncing',
      'up_to_date',
      'retrying',
      'needs_reauth',
      'paused_structure_changed',
      'capacity_reached',
      'needs_attention',
      'paused_archived',
      'disconnected'
    )
  ),
  consent_version text NOT NULL DEFAULT 'v1',
  include_notes boolean NOT NULL DEFAULT false,
  note_clear_pending boolean NOT NULL DEFAULT false,
  last_confirmed_sequence bigint NOT NULL DEFAULT 0,
  last_synced_at timestamptz,
  safe_error_code text,
  lease_owner text,
  lease_until timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  disconnected_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_sheet_connection_per_space
  ON private.google_sheet_connections(space_id)
  WHERE state NOT IN ('disabled', 'disconnected') AND disconnected_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_spreadsheet_id
  ON private.google_sheet_connections(spreadsheet_id)
  WHERE spreadsheet_id IS NOT NULL
    AND state NOT IN ('disabled', 'disconnected')
    AND disconnected_at IS NULL;

CREATE TABLE IF NOT EXISTS private.google_oauth_grants (
  connection_id uuid PRIMARY KEY REFERENCES private.google_sheet_connections(id) ON DELETE CASCADE,
  vault_refresh_secret_id uuid NOT NULL,
  granted_scopes text[] NOT NULL,
  google_sub text NOT NULL,
  credential_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS private.integration_oauth_contexts (
  state_hash text PRIMARY KEY,
  encrypted_verifier text NOT NULL,
  encryption_key_version text NOT NULL,
  session_hash text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  intent text NOT NULL CHECK (intent IN ('connect', 'reauth')),
  expected_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);

CREATE TABLE IF NOT EXISTS private.sheet_sync_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  source_sequence bigint NOT NULL,
  resource_type text NOT NULL CHECK (resource_type IN ('expense', 'space')),
  resource_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('upsert', 'delete', 'metadata', 'clear_notes')),
  committed_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  ack_state text NOT NULL DEFAULT 'pending' CHECK (ack_state IN ('pending', 'acked', 'dead_letter', 'cancelled')),
  last_error_code text,
  UNIQUE (space_id, source_sequence)
);
CREATE INDEX IF NOT EXISTS idx_sheet_sync_outbox_pending
  ON private.sheet_sync_outbox(ack_state, next_attempt_at, space_id, source_sequence)
  WHERE ack_state = 'pending';

CREATE TABLE IF NOT EXISTS private.sheet_snapshot_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES private.google_sheet_connections(id) ON DELETE CASCADE,
  generation integer NOT NULL,
  row_index integer NOT NULL,
  expense_id uuid NOT NULL,
  projected_cells jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  UNIQUE (connection_id, generation, expense_id),
  UNIQUE (connection_id, generation, row_index)
);

CREATE TABLE IF NOT EXISTS private.sheet_row_slots (
  connection_id uuid NOT NULL REFERENCES private.google_sheet_connections(id) ON DELETE CASCADE,
  generation integer NOT NULL,
  expense_id uuid NOT NULL,
  row_index integer NOT NULL CHECK (row_index >= 2),
  last_written_version integer NOT NULL DEFAULT 0,
  last_written_sequence bigint NOT NULL DEFAULT 0,
  record_status text NOT NULL DEFAULT 'active' CHECK (record_status IN ('active', 'deleted')),
  PRIMARY KEY (connection_id, generation, expense_id),
  UNIQUE (connection_id, generation, row_index)
);

CREATE TABLE IF NOT EXISTS private.sheet_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES private.google_sheet_connections(id) ON DELETE CASCADE,
  generation integer NOT NULL,
  snapshot_watermark bigint NOT NULL DEFAULT 0,
  cursor_offset integer NOT NULL DEFAULT 0,
  lease_version integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed', 'cancelled')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON ALL TABLES IN SCHEMA private TO service_role;
  END IF;
END
$$;
