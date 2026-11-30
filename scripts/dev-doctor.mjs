import { existsSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { postgresConfig } from './postgres-config.mjs';
if (existsSync('.env.local')) process.loadEnvFile('.env.local');
let failed = false;
for (const key of ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY', 'DATABASE_URL', 'AUTH_SESSION_ENCRYPTION_KEYS_JSON', 'INVITE_CONTEXT_ENCRYPTION_KEYS_JSON', 'MFA_RECOVERY_PEPPERS_JSON', 'CURSOR_SIGNING_KEY_BASE64']) {
  const present = Boolean(process.env[key]?.trim());
  console.log(`${present ? 'OK' : 'MISSING'} ${key}`);
  if (!present) failed = true;
}
if (!failed) {
  const client = new pg.Client({ ...postgresConfig(process.env.DATABASE_URL), connectionTimeoutMillis: 10000 });
  try {
    await client.connect();
    const result = await client.query('SELECT version FROM private.schema_migrations');
    const applied = new Set(result.rows.map(row => row.version));
    const pending = readdirSync('supabase/migrations').filter(file => file.endsWith('.sql') && !applied.has(file));
    console.log(pending.length ? `PENDING migrations: ${pending.join(', ')}` : 'OK database migrations');
    if (pending.length) failed = true;
    const rt = await client.query("SELECT to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL AS ready");
    console.log(rt.rows[0].ready ? 'OK Supabase Realtime broker' : 'MISSING Supabase Realtime broker (SQL test DB alone does not provide WebSockets)');
    if (!rt.rows[0].ready) failed = true;
  } catch (error) {
    console.error(`Database check failed (${error.code || 'connection/query error'}). No credentials printed.`);
    failed = true;
  } finally { await client.end(); }
}
console.log(`Local origin: http://localhost:${process.env.VOYARA_DEV_PORT || 3100}. Supabase Auth redirect allowlist must include this exact origin + /auth/callback (and https variant for dev:https).`);
console.log('Cloud-backed dev uses real remote storage/database: use a dedicated test space and synthetic data. DB fixture tests are isolated in voyara_test.');
process.exitCode = failed ? 1 : 0;
