import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { postgresConfig, assertLocalTestDatabase } from "./postgres-config.mjs";

const { Client } = pg;

function loadDotEnvLocalSilently() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return {};
  const out = {};
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith("'") && val.endsWith("'")) ||
      (val.startsWith('"') && val.endsWith('"'))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

export async function applyMigrations(connectionString, options = {}) {
  if (!connectionString) {
    throw new Error("Missing database connection string");
  }
  if (options.bootstrapSupabaseCompat) assertLocalTestDatabase(connectionString);
  const client = new Client({
    ...postgresConfig(connectionString, process.env.DATABASE_SSL_CA),
    connectionTimeoutMillis: 10_000,
  });

  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock(761092341)");
    if (options.bootstrapSupabaseCompat) {
      await client.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
            CREATE ROLE anon NOLOGIN;
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
            CREATE ROLE authenticated NOLOGIN;
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
            CREATE ROLE service_role NOLOGIN BYPASSRLS;
          END IF;
        END
        $$;

        CREATE SCHEMA IF NOT EXISTS auth;
        GRANT USAGE ON SCHEMA auth TO PUBLIC, anon, authenticated, service_role;

        CREATE TABLE IF NOT EXISTS auth.users (
          id uuid PRIMARY KEY,
          email text,
          raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
          created_at timestamptz NOT NULL DEFAULT now()
        );

        ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
        ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz;
        ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS last_sign_in_at timestamptz;
        ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS banned_until timestamptz;
        CREATE TABLE IF NOT EXISTS auth.identities (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
          provider text NOT NULL, provider_id text NOT NULL,
          identity_data jsonb NOT NULL DEFAULT '{}'::jsonb,
          UNIQUE(provider, provider_id)
        );

        CREATE TABLE IF NOT EXISTS auth.sessions (
          id uuid PRIMARY KEY,
          user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
          aal text NOT NULL DEFAULT 'aal1',
          not_after timestamptz,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS auth.mfa_factors (
          id uuid PRIMARY KEY,
          user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
          factor_type text NOT NULL DEFAULT 'totp',
          status text NOT NULL DEFAULT 'unverified',
          created_at timestamptz NOT NULL DEFAULT now()
        );

        CREATE OR REPLACE FUNCTION auth.uid()
        RETURNS uuid
        LANGUAGE sql
        STABLE
        AS $fn$
          SELECT NULLIF(
            COALESCE(
              current_setting('request.jwt.claim.sub', true),
              (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
            ),
            ''
          )::uuid;
        $fn$;

        CREATE OR REPLACE FUNCTION auth.role()
        RETURNS text
        LANGUAGE sql
        STABLE
        AS $fn$
          SELECT COALESCE(
            NULLIF(current_setting('request.jwt.claim.role', true), ''),
            (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
            current_user
          );
        $fn$;

        CREATE SCHEMA IF NOT EXISTS storage;
        CREATE TABLE IF NOT EXISTS storage.buckets (
          id text PRIMARY KEY,
          name text NOT NULL,
          public boolean NOT NULL DEFAULT false,
          file_size_limit bigint,
          allowed_mime_types text[]
        );
        CREATE TABLE IF NOT EXISTS storage.objects (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          bucket_id text NOT NULL REFERENCES storage.buckets(id),
          name text NOT NULL,
          UNIQUE (bucket_id, name)
        );
        ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

        GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      `);
    }

    await client.query(`CREATE SCHEMA IF NOT EXISTS private;`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS private.schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const migrationsDir = path.resolve(process.cwd(), "supabase/migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    const appliedRes = await client.query(
      "SELECT version FROM private.schema_migrations"
    );
    const applied = new Set(appliedRes.rows.map((r) => r.version));

    const newlyApplied = [];
    for (const file of files) {
      if (applied.has(file) && !options.forceReapply) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO private.schema_migrations (version) VALUES ($1)
           ON CONFLICT (version) DO UPDATE SET applied_at = now()`,
          [file]
        );
        await client.query("COMMIT");
        newlyApplied.push(file);
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration failed in ${file}: ${err.message}`);
      }
    }
    return { totalFiles: files.length, newlyApplied };
  } finally {
    await client.query("SELECT pg_advisory_unlock(761092341)").catch(() => {});
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const localEnv = loadDotEnvLocalSilently();
  const dbUrl =
    process.env.TEST_DATABASE_URL ||
    process.env.DATABASE_URL ||
    localEnv.DATABASE_URL;
  const bootstrapCompat = process.argv.includes("--bootstrap-compat");

  applyMigrations(dbUrl, { bootstrapSupabaseCompat: bootstrapCompat })
    .then((res) => {
      console.log(
        `Migrations complete: ${res.newlyApplied.length} newly applied (${res.totalFiles} total files).`
      );
    })
    .catch((err) => {
      console.error("Migration error:", err.message);
      process.exit(1);
    });
}
