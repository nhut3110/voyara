import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/server/env";

/**
 * Creates a strictly request-scoped Supabase client authenticated ONLY with the
 * caller's verified user JWT. Enforces Postgres RLS on every query and RPC.
 */
export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  const env = getServerEnv();
  return createClient(env.supabaseUrl, env.supabasePublishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          cache: "no-store",
        }),
    },
  });
}

/**
 * Creates a backend-only privileged Supabase client strictly for private Storage
 * byte delivery (after RLS parent authorization) and Auth admin recovery operations.
 * NEVER use for ordinary tenant queries!
 */
export function createPrivilegedSupabaseClient(): SupabaseClient {
  const env = getServerEnv();
  return createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          cache: "no-store",
        }),
    },
  });
}
