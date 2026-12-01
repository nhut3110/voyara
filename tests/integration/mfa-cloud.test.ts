import { createHmac, randomBytes } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/server/env";
import { createPrivilegedSupabaseClient } from "@/server/db/supabase";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { verifyAccessJwt } from "@/server/auth/identity";
import { createOrRotateWebSession, type AuthenticatedWebSession } from "@/server/auth/session";
import { sha256Hex, decryptWithKeyRing } from "@/server/security/crypto";
import { enrollTotpFactor, challengeAndVerifyTotpFactor, getVerifiedTotpFactorId } from "@/server/auth/mfa";

function totp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.toUpperCase().replace(/=+$/, "")].map((char) => alphabet.indexOf(char).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = digest[digest.length - 1]! & 15;
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).toString().padStart(6, "0");
}

/** Explicit opt-in only: creates and deletes one temporary Auth user. No existing users are changed. */
describe.skipIf(process.env.VOYARA_TEST_CLOUD_AUTH !== "1")("Supabase cloud TOTP enablement (isolated temporary account)", () => {
  let userId: string | undefined;
  let authError = "";
  const realFetch = globalThis.fetch;

  afterAll(async () => {
    vi.unstubAllGlobals();
    if (userId) {
      const admin = createPrivilegedSupabaseClient();
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw new Error("MFA fixture cleanup failed");
    }
    if (globalThis.__voyaraPrivatePgPool) { await globalThis.__voyaraPrivatePgPool.end(); globalThis.__voyaraPrivatePgPool = undefined; }
  });
  it("enrolls a real QR secret, rejects bad OTP, upgrades to AAL2 and issues ten hashed recovery codes", async () => {
    vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const response = await realFetch(input, init);
      if (String(input).includes("/factors/") && !response.ok) {
        const error = await response.clone().json().catch(() => ({})) as { error_code?: string; code?: string };
        authError = `HTTP ${response.status} ${error.error_code ?? error.code ?? "unknown"}`;
      }
      return response;
    });
    const env = getServerEnv();
    const admin = createPrivilegedSupabaseClient();
    const email = `voyara-mfa-fixture-${randomBytes(8).toString("hex")}@example.com`;
    const { data: created, error: creationError } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { display_name: "MFA isolated fixture" } });
    if (creationError || !created.user) throw new Error(`Fixture creation failed: ${creationError?.code ?? "unknown"}`);
    userId = created.user.id;
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (linkError || !link.properties?.hashed_token) throw new Error("Fixture token generation failed");
    const client = createClient(env.supabaseUrl, env.supabasePublishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: signed, error: signError } = await client.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
    if (signError || !signed.session) throw new Error(`Fixture auth failed: ${signError?.code ?? "unknown"}`);
    const tokens = signed.session;
    const claims = await verifyAccessJwt(tokens.access_token);
    const original = await createOrRotateWebSession({ userId, authSessionId: claims.sessionId, aal: "aal1", tokens: { accessToken: tokens.access_token, refreshToken: tokens.refresh_token, expiresAt: tokens.expires_at! } });
    const originalProof = await getPrivatePgPool().query("UPDATE private.web_sessions SET reauth_verified_at = now() - interval '2 minutes' WHERE session_hash = $1 RETURNING reauth_verified_at", [sha256Hex(original.rawSessionSecret)]);
    const session = { userId, accessToken: tokens.access_token, sessionHash: sha256Hex(original.rawSessionSecret), aal: "aal1", isRecentReauth: false } as AuthenticatedWebSession;
    const factor = await enrollTotpFactor(session);
    expect(factor.uri).toMatch(/^otpauth:\/\/totp\//);
    expect(factor.secret).toBeTruthy();
    let code = totp(factor.secret!);
    const wrong = code === "000000" ? "111111" : "000000";
    await expect(challengeAndVerifyTotpFactor({ session, factorId: factor.factor_id, code: wrong })).rejects.toMatchObject({ code: "MFA_INVALID_CODE" });
    code = totp(factor.secret!);
    const verified = await challengeAndVerifyTotpFactor({ session, factorId: factor.factor_id, code }).catch((error: unknown) => { throw new Error(`Valid OTP rejected: ${error instanceof Error ? error.message : authError}`); });
    expect(verified.recoveryCodes).toHaveLength(10);
    const pool = getPrivatePgPool();
    const security = await pool.query("SELECT mfa_required FROM private.account_security WHERE user_id = $1", [userId]);
    expect(security.rows[0]?.mfa_required).toBe(true);
    const old = await pool.query("SELECT revoked_at FROM private.web_sessions WHERE session_hash = $1", [session.sessionHash]);
    expect(old.rows[0]?.revoked_at).toBeTruthy();
    const upgraded = await pool.query("SELECT aal, ciphertext_tokens, encryption_key_version, reauth_verified_at FROM private.web_sessions WHERE session_hash = $1", [sha256Hex(verified.rotatedSession.rawSessionSecret)]);
    expect(upgraded.rows[0]?.aal).toBe("aal2");
    expect(upgraded.rows[0]?.reauth_verified_at).toEqual(originalProof.rows[0]?.reauth_verified_at);
    const stored = upgraded.rows[0]!;
    const pair = JSON.parse(decryptWithKeyRing(env.sessionKeyRing, stored.ciphertext_tokens, stored.encryption_key_version, `web_session:${userId}:${sha256Hex(verified.rotatedSession.rawSessionSecret)}`)) as { accessToken: string };
    expect(await getVerifiedTotpFactorId({ ...session, accessToken: pair.accessToken })).toBe(factor.factor_id);
    const recovery = await pool.query("SELECT code_hash FROM private.mfa_recovery_codes WHERE user_id = $1", [userId]);
    expect(recovery.rowCount).toBe(10);
    for (const row of recovery.rows) expect(verified.recoveryCodes).not.toContain(row.code_hash);
  }, 90_000);
});
