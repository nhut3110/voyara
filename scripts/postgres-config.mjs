import supabaseCa from '../config/supabase-ca.mjs';
import { rootCertificates } from 'node:tls';

// Public root certificate linked by Supabase Dashboard > Database > Settings.


/** Shared by runtime and migration tooling. Never accept TLS options from a DSN. */
export function postgresConfig(connectionString, ca) {
  const url = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('INVALID_DATABASE_PROTOCOL');
  }
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  // pg connection-string SSL parameters can override the explicit TLS policy.
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith('ssl') || key === 'uselibpqcompat' || key === 'host') {
      url.searchParams.delete(key);
    }
  }
  return {
    connectionString: url.toString(),
    ssl: isLocal ? false : { rejectUnauthorized: true, ca: ca || [...rootCertificates, supabaseCa] },
  };
}

export function assertLocalTestDatabase(connectionString) {
  const url = new URL(connectionString);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      !/^\/voyara_test(?:_[a-z0-9_]+)?$/.test(url.pathname)) {
    throw new Error('BOOTSTRAP_REQUIRES_ISOLATED_LOCAL_TEST_DATABASE');
  }
}
