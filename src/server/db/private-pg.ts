import "server-only";
import pg from "pg";
import { getServerEnv } from "@/server/env";
import { postgresConfig } from "../../../scripts/postgres-config.mjs";

const { Pool } = pg;

declare global {
  var __voyaraPrivatePgPool: pg.Pool | undefined;
}

/**
 * Server-only Postgres pool for accessing the unexposed `private` schema
 * (encrypted web sessions, OAuth PKCE contexts, MFA recovery hashes, Vault wrappers,
 * scoped FX quote grants, AI drafts/cooldowns, and Sheets outbox).
 */
export function getPrivatePgPool(): pg.Pool {
  if (globalThis.__voyaraPrivatePgPool) {
    return globalThis.__voyaraPrivatePgPool;
  }
  const env = getServerEnv();
  if (!env.databaseUrl) {
    throw new Error("DATABASE_URL_NOT_CONFIGURED");
  }
  const pool = new Pool({
    ...postgresConfig(env.databaseUrl, process.env.DATABASE_SSL_CA),
    max: 3,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  globalThis.__voyaraPrivatePgPool = pool;
  return pool;
}

export async function withPrivateTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const pool = getPrivatePgPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await fn(client);
    await client.query("COMMIT");
    return res;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
