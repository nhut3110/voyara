import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
import pg from "pg";
import { randomUUID, randomBytes } from "node:crypto";
import { applyMigrations } from "../../scripts/run-migrations.mjs";
import { assertLocalTestDatabase } from "../../scripts/postgres-config.mjs";
const dbUrl =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres:voyara_local_test@127.0.0.1:55439/voyara_test";
let pool: pg.Pool;
vi.mock("@/server/db/private-pg", () => ({
  getPrivatePgPool: () => pool,
  withPrivateTransaction: async (
    fn: (c: pg.PoolClient) => Promise<unknown>,
  ) => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const v = await fn(c);
      await c.query("COMMIT");
      return v;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  },
}));
import { setUserBan } from "@/server/admin/moderation";
import { getAdminMetrics } from "@/server/admin/metrics";
import { SUPER_ADMIN } from "@/server/admin/identity";
import {
  requireSuperAdminIdentity,
  isAdminUnlocked,
} from "@/server/admin/access";
import type { AuthenticatedWebSession } from "@/server/auth/session";
const userId = randomUUID(),
  authId = randomUUID(),
  sessionHash = randomBytes(32).toString("hex");
const session = { userId, sessionHash } as AuthenticatedWebSession;
beforeAll(async () => {
  assertLocalTestDatabase(dbUrl);
  await applyMigrations(dbUrl, { bootstrapSupabaseCompat: true });
  pool = new pg.Pool({ connectionString: dbUrl, max: 3 });
  await pool.query(
    "INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())",
    [userId, `admin-test-${userId}@example.test`],
  );
  await pool.query("INSERT INTO auth.sessions(id,user_id) VALUES($1,$2)", [
    authId,
    userId,
  ]);
  await pool.query(
    `INSERT INTO private.web_sessions(session_hash,user_id,auth_session_id,ciphertext_tokens,encryption_key_version,csrf_hash,idle_expires_at,absolute_expires_at)
 VALUES($1,$2,$3,'fixture','fixture','fixture',now()+interval '1 hour',now()+interval '1 day')`,
    [sessionHash, userId, authId],
  );
});
afterAll(async () => {
  if (pool) {
    await pool.query(
      "DELETE FROM private.admin_audit_events WHERE actor_id=$1 OR target_id=$2",
      [SUPER_ADMIN.userId, userId],
    );
    await pool.query("DELETE FROM auth.users WHERE id=$1", [userId]);
    await pool.query("DELETE FROM private.rate_limits WHERE bucket_key=$1",[`admin_denied:${userId}`]);
    await pool.end();
  }
});
describe("Admin DB isolation and enforcement", () => {
  it("neither owner nor shared authenticated clients can read stored endpoint columns directly", async () => {
    const grants=await pool.query("SELECT has_table_privilege('authenticated','public.space_ai_settings','SELECT') table_read,has_column_privilege('authenticated','public.space_ai_settings','base_url','SELECT') url_read");
    expect(grants.rows[0]).toEqual({table_read:false,url_read:false});
    const c=await pool.connect();try{await c.query('BEGIN');await c.query('SET LOCAL ROLE authenticated');await expect(c.query('SELECT base_url FROM public.space_ai_settings')).rejects.toMatchObject({code:'42501'});await c.query('ROLLBACK');}finally{c.release();}
  });

  it("ordinary accounts cannot read bans/audit data or run cleanup directly", async () => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SET LOCAL ROLE authenticated");
      await expect(
        c.query("SELECT * FROM private.admin_audit_events"),
      ).rejects.toMatchObject({ code: "42501" });
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SET LOCAL ROLE authenticated");
      await expect(
        c.query("SELECT * FROM private.admin_user_bans"),
      ).rejects.toMatchObject({ code: "42501" });
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SET LOCAL ROLE authenticated");
      await expect(
        c.query("SELECT private.cleanup_admin_audit()"),
      ).rejects.toMatchObject({ code: "42501" });
      await c.query("ROLLBACK");
    } finally {
      c.release();
    }
  });
  it("an ordinary user cannot become admin with a matching profile email or client fields", async () => {
    await expect(requireSuperAdminIdentity(session)).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      setUserBan(userId, userId, true, "test"),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("coalesces concurrent denied accesses into one audit event", async () => {
    await Promise.allSettled(Array.from({length:6},()=>requireSuperAdminIdentity(session)));
    const events=await pool.query("SELECT count(*)::int count FROM private.admin_audit_events WHERE actor_id=$1 AND action='access'",[userId]);
    expect(events.rows[0].count).toBe(1);
  });
  it("ban revokes all sessions, blocks existing JWT RLS and prevents Auth login", async () => {
    await setUserBan(SUPER_ADMIN.userId, userId, true, "Fixture moderation");
    const state = await pool.query(
      `SELECT (SELECT count(*) FROM private.admin_user_bans WHERE user_id=$1)::int bans,
   (SELECT revoked_at IS NOT NULL FROM private.web_sessions WHERE session_hash=$2) revoked,
   (SELECT count(*) FROM private.revoked_auth_sessions WHERE auth_session_id=$3)::int blocked,
   (SELECT banned_until>now() FROM auth.users WHERE id=$1) auth_banned`,
      [userId, sessionHash, authId],
    );
    expect(state.rows[0]).toEqual({
      bans: 1,
      revoked: true,
      blocked: 1,
      auth_banned: true,
    });
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({
          sub: userId,
          session_id: authId,
          iat: Math.floor(Date.now() / 1000),
          aal: "aal1",
        }),
      ]);
      expect(
        (await c.query("SELECT private.access_session_allowed() allowed"))
          .rows[0].allowed,
      ).toBe(false);
      await c.query("ROLLBACK");
    } finally {
      c.release();
    }
  });
  it("unban never revives previously revoked sessions or tokens", async () => {
    await setUserBan(SUPER_ADMIN.userId, userId, false, "Fixture restore");
    expect(
      (
        await pool.query(
          "SELECT count(*)::int count FROM private.admin_user_bans WHERE user_id=$1",
          [userId],
        )
      ).rows[0].count,
    ).toBe(0);
    expect(
      (
        await pool.query("SELECT banned_until FROM auth.users WHERE id=$1", [
          userId,
        ])
      ).rows[0].banned_until,
    ).toBeNull();
    expect(
      (
        await pool.query(
          "SELECT revoked_at IS NOT NULL revoked FROM private.web_sessions WHERE session_hash=$1",
          [sessionHash],
        )
      ).rows[0].revoked,
    ).toBe(true);
  });
  it("protects super admin from ban at service and DB boundaries", async () => {
    await expect(
      setUserBan(SUPER_ADMIN.userId, SUPER_ADMIN.userId, true, "bad"),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      pool.query(
        "INSERT INTO private.admin_user_bans(user_id,reason) VALUES($1,'bad')",
        [SUPER_ADMIN.userId],
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });
  it("unlock is bound to session, expiration and the current PIN version", async () => {
    await pool.query(
      "UPDATE private.web_sessions SET revoked_at=NULL WHERE session_hash=$1",
      [sessionHash],
    );
    await pool.query(
      "INSERT INTO private.account_confirmation_pins(user_id,pin_hash,salt,pepper_version) VALUES($1,repeat('a',64),repeat('b',32),'fixture')",
      [userId],
    );
    expect(await isAdminUnlocked(session)).toBe(false);
    await pool.query(
      `UPDATE private.web_sessions SET admin_unlocked_until=now()+interval '10 minutes',admin_pin_version=(SELECT updated_at FROM private.account_confirmation_pins WHERE user_id=$1) WHERE session_hash=$2`,
      [userId, sessionHash],
    );
    expect(await isAdminUnlocked(session)).toBe(true);
    expect(
      await isAdminUnlocked({ ...session, sessionHash: "different" }),
    ).toBe(false);
    await pool.query(
      "UPDATE private.account_confirmation_pins SET updated_at=now()+interval '1 second' WHERE user_id=$1",
      [userId],
    );
    expect(await isAdminUnlocked(session)).toBe(false);
  });
  it("deletes only old admin audit logs and keeps recent entries", async () => {
    await pool.query(
      `INSERT INTO private.admin_audit_events(actor_id,action,outcome,created_at) VALUES($1,'fixture_old','success',now()-interval '4 days'),($1,'fixture_new','success',now())`,
      [userId],
    );
    await pool.query("SELECT private.cleanup_admin_audit()");
    const r = await pool.query(
      "SELECT action FROM private.admin_audit_events WHERE actor_id=$1 AND action LIKE 'fixture_%'",
      [userId],
    );
    expect(r.rows).toEqual([{ action: "fixture_new" }]);
  });
  it("executes every dashboard query with real schemas and returns no credential/payload fields", async () => {
    const result = await getAdminMetrics("admin-test-", 1, 1);
    expect(result.user_total).toBeGreaterThanOrEqual(1);
    expect(result.activity).toHaveLength(14);
    expect(result.database.bytes).toBeDefined();
    expect(JSON.stringify(result)).not.toMatch(
      /ciphertext|api_key|sealed_payload|refresh_token|pin_hash/,
    );
  });
});
