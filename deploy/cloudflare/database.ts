import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
const context = new AsyncLocalStorage<pg.Pool>();
export async function withWorkerDatabase<T>(fn: () => Promise<T>, binding?: {connectionString: string}): Promise<T> {
  if (!binding?.connectionString) throw new Error("AI_HYPERDRIVE_NOT_CONFIGURED");
  // This connection is to the in-runtime Hyperdrive binding, not a public DB.
  // Hyperdrive's origin uses verify-full + the verified Supabase CA and no cache.
  // Do not apply the external Node postgresConfig SSL options to this binding.
  const pool = new pg.Pool({connectionString: binding.connectionString, max: 3, connectionTimeoutMillis: 10000});
  try { return await context.run(pool, fn); }
  finally { await pool.end(); }
}
export function getPrivatePgPool() {
  const pool = context.getStore();
  if (!pool) throw new Error("WORKER_DATABASE_SCOPE_REQUIRED");
  return pool;
}
export async function withPrivateTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPrivatePgPool().connect();
  try { await client.query("BEGIN"); const result = await fn(client); await client.query("COMMIT"); return result; }
  catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
