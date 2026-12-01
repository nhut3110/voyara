import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { applyMigrations } from "../../scripts/run-migrations.mjs";
import { assertLocalTestDatabase } from "../../scripts/postgres-config.mjs";
import type { AuthenticatedWebSession } from "@/server/auth/session";
const dbUrl = process.env.TEST_DATABASE_URL || "postgresql://postgres:voyara_local_test@127.0.0.1:55439/voyara_test";
let pool: pg.Pool;
const ring = { activeVersion: "fixture", keys: { fixture: randomBytes(32) } };
vi.mock("@/server/env", () => ({ getServerEnv: () => ({ mfaRecoveryPepperRing: ring }) }));
vi.mock("@/server/db/private-pg", () => ({ getPrivatePgPool: () => pool, withPrivateTransaction: async (fn: (c: pg.PoolClient) => Promise<unknown>) => {
  const client = await pool.connect();
  try { await client.query("BEGIN"); const value = await fn(client); await client.query("COMMIT"); return value; }
  catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
} }));
import { requireConfirmationPin, setConfirmationPin } from "@/server/auth/confirmation-pin";
const userId = randomUUID();
const sessionHash = randomBytes(32).toString("hex");
const session = { userId, sessionHash, isRecentReauth: false } as AuthenticatedWebSession;
beforeAll(async () => {
  assertLocalTestDatabase(dbUrl);
  await applyMigrations(dbUrl, { bootstrapSupabaseCompat: true });
  pool = new pg.Pool({ connectionString: dbUrl, max: 8 });
  await pool.query("INSERT INTO auth.users (id, email) VALUES ($1, $2)", [userId, `pin-${userId}@example.test`]);
  await pool.query(`INSERT INTO private.web_sessions (session_hash, user_id, ciphertext_tokens, encryption_key_version, csrf_hash, idle_expires_at, absolute_expires_at)
    VALUES ($1, $2, 'fixture', 'fixture', 'fixture', now() + interval '1 hour', now() + interval '1 day')`, [sessionHash, userId]);
});
afterAll(async () => {
  if (pool) { await pool.query("DELETE FROM auth.users WHERE id = $1", [userId]); await pool.query("DELETE FROM private.rate_limits WHERE bucket_key = $1", [`confirmation_pin:${userId}`]); await pool.end(); }
});
describe("PIN persistence, concurrent attempts and Google proof consumption", () => {
  it("stores only a salted hash and makes failed guesses survive transaction commit", async () => {
    await setConfirmationPin(session, "012345");
    const stored = await pool.query("SELECT * FROM private.account_confirmation_pins WHERE user_id = $1", [userId]);
    expect(stored.rows[0]?.pin_hash).not.toContain("012345");
    await expect(requireConfirmationPin(session, "654321")).rejects.toMatchObject({ code: "PIN_INVALID" });
    const counted = await pool.query("SELECT failed_attempts FROM private.account_confirmation_pins WHERE user_id = $1", [userId]);
    expect(counted.rows[0]?.failed_attempts).toBe(1);
  });
  it("serializes simultaneous wrong guesses and locks on the fifth", async () => {
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => requireConfirmationPin(session, "654321")));
    expect(results.every((r) => r.status === "rejected")).toBe(true);
    const state = await pool.query("SELECT failed_attempts, locked_until > now() AS locked FROM private.account_confirmation_pins WHERE user_id = $1", [userId]);
    expect(state.rows[0]?.failed_attempts).toBe(5);
    expect(state.rows[0]?.locked).toBe(true);
    await expect(requireConfirmationPin(session, "012345")).rejects.toMatchObject({ code: "PIN_LOCKED" });
  });
  it("requires real fresh Google proof even if a caller claims isRecentReauth", async () => {
    await expect(setConfirmationPin({ ...session, isRecentReauth: true }, "111222")).rejects.toMatchObject({ code: "REAUTH_REQUIRED" });
    await pool.query("UPDATE private.web_sessions SET reauth_verified_at = now() WHERE session_hash = $1", [sessionHash]);
    const reset = await Promise.allSettled([setConfirmationPin(session, "111222"), setConfirmationPin(session, "333444")]);
    expect(reset.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(reset.filter((r) => r.status === "rejected")).toHaveLength(1);
    const proof = await pool.query("SELECT reauth_verified_at FROM private.web_sessions WHERE session_hash = $1", [sessionHash]);
    expect(proof.rows[0]?.reauth_verified_at).toBeNull();
    const accepted = await Promise.allSettled([requireConfirmationPin(session, "111222"), requireConfirmationPin(session, "333444")]);
    expect(accepted.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
  it("does not spend failed-guess budget on successful confirmations", async () => {
    await pool.query("UPDATE private.web_sessions SET reauth_verified_at = now() WHERE session_hash = $1", [sessionHash]);
    await setConfirmationPin(session, "987654");
    await requireConfirmationPin(session, "987654");
    await requireConfirmationPin(session, "987654");
    const limit = await pool.query("SELECT hit_count FROM private.rate_limits WHERE bucket_key = $1", [`confirmation_pin:${userId}`]);
    expect(limit.rows[0]?.hit_count).toBe(0);
  });
  it("denies direct reads of PIN hashes for public Supabase roles", async () => {
    const client = await pool.connect();
    try {
      for (const role of ["anon", "authenticated", "service_role"]) {
        await client.query("BEGIN"); await client.query(`SET LOCAL ROLE ${role}`);
        await expect(client.query("SELECT * FROM private.account_confirmation_pins")).rejects.toBeTruthy();
        await client.query("ROLLBACK");
      }
    } finally { client.release(); }
  });
});
