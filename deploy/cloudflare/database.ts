import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { getServerEnv } from "../../src/server/env";
import { postgresConfig } from "../../scripts/postgres-config.mjs";
const context = new AsyncLocalStorage<pg.Pool>();
export async function withWorkerDatabase<T>(fn: () => Promise<T>): Promise<T> {
  const env = getServerEnv();
  if (!env.databaseUrl) throw new Error("DATABASE_URL_NOT_CONFIGURED");
  const pool = new pg.Pool({ ...postgresConfig(env.databaseUrl, process.env.DATABASE_SSL_CA), max: 3, connectionTimeoutMillis: 10000 });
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
