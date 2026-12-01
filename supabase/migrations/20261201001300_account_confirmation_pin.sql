-- PIN hashes are server-only; no plaintext or reversible PIN is stored.
CREATE TABLE private.account_confirmation_pins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pin_hash text NOT NULL CHECK (length(pin_hash) = 64),
  salt text NOT NULL CHECK (length(salt) = 32),
  pepper_version text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.account_confirmation_pins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.account_confirmation_pins FROM PUBLIC, anon, authenticated, service_role;
