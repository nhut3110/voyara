import { describe, expect, it } from "vitest";
import {
  loadPublicEnv,
  loadServerEnv,
  validateAiDefaultReadiness,
} from "@/server/env";
import {
  decryptWithKeyRing,
  encryptWithKeyRing,
  hashRecoveryCode,
  signOpaqueCursor,
  verifyOpaqueCursor,
  verifyRecoveryCode,
} from "@/server/security/crypto";

function makeBase64Key(seedByte: number): string {
  return Buffer.alloc(32, seedByte).toString("base64");
}

function makeValidRawServerEnv(): Record<string, string> {
  return {
    NEXT_PUBLIC_APP_NAME: "Voyara",
    NEXT_PUBLIC_APP_ENV: "development",
    NEXT_PUBLIC_API_BASE_PATH: "/api/v1",
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
    APP_ENV: "development",
    APP_ORIGIN: "https://localhost:3000",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
    SUPABASE_SECRET_KEY: "sb_secret_fixture",
    AUTH_SESSION_ACTIVE_KEY_VERSION: "v1",
    AUTH_SESSION_ENCRYPTION_KEYS_JSON: JSON.stringify({
      v1: makeBase64Key(1),
      v0: makeBase64Key(9),
    }),
    INVITE_CONTEXT_ACTIVE_KEY_VERSION: "v1",
    INVITE_CONTEXT_ENCRYPTION_KEYS_JSON: JSON.stringify({
      v1: makeBase64Key(2),
    }),
    MFA_RECOVERY_ACTIVE_PEPPER_VERSION: "v1",
    MFA_RECOVERY_PEPPERS_JSON: JSON.stringify({
      v1: makeBase64Key(3),
    }),
    CURSOR_SIGNING_KEY_BASE64: makeBase64Key(4),
    TURNSTILE_SECRET_KEY: "",
    AI_DEFAULT_ENABLED: "false",
    AI_DEFAULT_PROVIDER_ID: "nvidia",
    AI_DEFAULT_BASE_URL: "https://integrate.api.nvidia.com/v1",
    AI_DEFAULT_API_KEY: "",
    AI_DEFAULT_MODEL: "",
    AI_DEFAULT_CONFIG_VERSION: "v1",
    AI_PROVIDER_REGISTRY_JSON: JSON.stringify([
      { id: "openai", base_url: "https://api.openai.com/v1" },
      { id: "nvidia", base_url: "https://integrate.api.nvidia.com/v1" },
    ]),
    AI_FREE_MIN_INTERVAL_MS: "5000",
    AI_FREE_DAILY_TURN_LIMIT_PER_USER: "30",
    AI_DEFAULT_DAILY_TOKEN_LIMIT: "1000000",
    AI_DEFAULT_MAX_CONCURRENT_REQUESTS: "10",
    AI_DAILY_TURN_LIMIT_PER_USER_SPACE: "30",
    AI_DAILY_TURN_LIMIT_PER_SPACE: "100",
    AI_DAILY_TOKEN_LIMIT_PER_SPACE: "100000",
    AI_MAX_CONCURRENT_TURNS_PER_USER: "1",
    AI_MAX_CONCURRENT_TURNS_PER_SPACE: "3",
    AI_MAX_MODEL_CALLS_PER_TURN: "2",
    AI_MAX_TOOL_CALLS_PER_TURN: "8",
    AI_MAX_OUTPUT_TOKENS: "1500",
    AI_PROVIDER_TIMEOUT_MS: "30000",
    AI_TURN_TIMEOUT_MS: "60000",
    FX_PROVIDER: "frankfurter_v2",
    FX_BASE_URL: "https://api.frankfurter.dev/v2",
    FX_CACHE_TTL_SECONDS: "3600",
    FX_REQUEST_TIMEOUT_MS: "5000",
    STORAGE_IMAGES_BUCKET: "voyara-images",
    STORAGE_QUARANTINE_BUCKET: "voyara-quarantine",
    GOOGLE_SHEETS_ENABLED: "false",
    AUTH_ENABLED_PROVIDERS: "google",
  };
}

describe("Environment validation (ENV-01..04)", () => {
  it("parses public env without exposing server secrets", () => {
    const raw = makeValidRawServerEnv();
    const pub = loadPublicEnv(raw);
    expect(pub).toEqual({
      appName: "Voyara",
      appEnv: "development",
      apiBasePath: "/api/v1",
      turnstileSiteKey: null,
    });
    expect(Object.keys(pub)).not.toContain("SUPABASE_SECRET_KEY");
  });

  it("accepts valid server env when optional AI default and Google Sheets are disabled", () => {
    const env = loadServerEnv(makeValidRawServerEnv());
    expect(env.appOrigin).toBe("https://localhost:3000");
    expect(env.authEnabledProviders).toEqual(["google"]);
    expect(env.aiDefault.enabled).toBe(false);
    expect(env.googleSheets.enabled).toBe(false);
  });

  it("does not enforce the obsolete free cooldown environment setting", () => {
    const raw = {
      ...makeValidRawServerEnv(),
      AI_FREE_MIN_INTERVAL_MS: "4999",
    };
    expect(() => loadServerEnv(raw)).not.toThrow();
  });

  it("rejects missing or non-32-byte encryption key ring", () => {
    const raw = {
      ...makeValidRawServerEnv(),
      AUTH_SESSION_ENCRYPTION_KEYS_JSON: JSON.stringify({ v1: "dG9vLXNob3J0" }),
    };
    expect(() => loadServerEnv(raw)).toThrow(/32 bytes/i);
  });

  it("rejects reused identical key material across session and invite-context rings", () => {
    const shared = makeBase64Key(7);
    const raw = {
      ...makeValidRawServerEnv(),
      AUTH_SESSION_ENCRYPTION_KEYS_JSON: JSON.stringify({ v1: shared }),
      INVITE_CONTEXT_ENCRYPTION_KEYS_JSON: JSON.stringify({ v1: shared }),
    };
    expect(() => loadServerEnv(raw)).toThrow(/independent/i);
  });

  it("rejects unsupported login providers in v1", () => {
    const raw = {
      ...makeValidRawServerEnv(),
      AUTH_ENABLED_PROVIDERS: "google,email",
    };
    expect(() => loadServerEnv(raw)).toThrow(/google/i);
  });

  it("fails closed on default AI readiness when enabled without API key or unapproved URL", () => {
    const rawMissingKey = {
      ...makeValidRawServerEnv(),
      AI_DEFAULT_ENABLED: "true",
      AI_DEFAULT_MODEL: "gpt-4o-mini",
      AI_DEFAULT_API_KEY: "",
    };
    const readinessMissing = validateAiDefaultReadiness(rawMissingKey);
    expect(readinessMissing.ready).toBe(false);

    const rawUnapproved = {
      ...makeValidRawServerEnv(),
      AI_DEFAULT_ENABLED: "true",
      AI_DEFAULT_PROVIDER_ID: "evil",
      AI_DEFAULT_BASE_URL: "https://evil.example.com/v1",
      AI_DEFAULT_MODEL: "gpt-4o-mini",
      AI_DEFAULT_API_KEY: "sk-test-123456",
    };
    const readinessEvil = validateAiDefaultReadiness(rawUnapproved);
    expect(readinessEvil.ready).toBe(false);
  });

  it("rejects non-HTTPS or path-containing production APP_ORIGIN", () => {
    const rawHttp = {
      ...makeValidRawServerEnv(),
      APP_ENV: "production",
      APP_ORIGIN: "http://voyara.example.com",
    };
    expect(() => loadServerEnv(rawHttp)).toThrow(/HTTPS/i);

    const rawWithPath = {
      ...makeValidRawServerEnv(),
      APP_ENV: "production",
      APP_ORIGIN: "https://voyara.example.com/subpath",
    };
    expect(() => loadServerEnv(rawWithPath)).toThrow(/origin/i);
  });
});

describe("Versioned AES-256-GCM, recovery HMAC, and cursor signing", () => {
  it("encrypts with active version, decrypts historical versions, and rejects AAD tampering", () => {
    const ring = {
      activeVersion: "v2",
      keys: {
        v1: Buffer.alloc(32, 11),
        v2: Buffer.alloc(32, 22),
      },
    };
    const sealedV1 = encryptWithKeyRing(
      { activeVersion: "v1", keys: ring.keys },
      "secret-refresh-token",
      "session:user-1"
    );
    expect(sealedV1.keyVersion).toBe("v1");
    expect(
      decryptWithKeyRing(ring, sealedV1.ciphertext, sealedV1.keyVersion, "session:user-1")
    ).toBe("secret-refresh-token");
    expect(() =>
      decryptWithKeyRing(ring, sealedV1.ciphertext, sealedV1.keyVersion, "session:user-2")
    ).toThrow();
  });

  it("hashes and verifies normalized one-time MFA recovery codes with pepper ring", () => {
    const peppers = {
      activeVersion: "v1",
      keys: { v1: Buffer.alloc(32, 33) },
    };
    const { codeHash, pepperVersion } = hashRecoveryCode(
      peppers,
      "abcd-efgh-ijkl-mnop",
      "user-uuid-1"
    );
    expect(
      verifyRecoveryCode(peppers, "ABCDEFGHIJKLMNOP", "user-uuid-1", codeHash, pepperVersion)
    ).toBe(true);
    expect(
      verifyRecoveryCode(peppers, "ABCDEFGHIJKLMNOP", "user-uuid-2", codeHash, pepperVersion)
    ).toBe(false);
  });

  it("signs and verifies space/filter-bound opaque pagination cursors", () => {
    const signingKey = Buffer.alloc(32, 44);
    const token = signOpaqueCursor(signingKey, {
      spaceId: "space-a",
      filterHash: "f1",
      lastExpenseDate: "2026-11-30",
      lastId: "exp-1",
    });
    const parsed = verifyOpaqueCursor(signingKey, token, "space-a", "f1");
    expect(parsed.lastId).toBe("exp-1");
    expect(() => verifyOpaqueCursor(signingKey, token, "space-b", "f1")).toThrow();
    expect(() => verifyOpaqueCursor(signingKey, token, "space-a", "f2")).toThrow();
  });
});

describe("AI compute credential isolation", () => {
  it("does not require or expose web auth/invite/MFA roots or elevated Supabase keys", () => {
    const raw = makeValidRawServerEnv();
    for (const key of Object.keys(raw)) {
      if (/^(AUTH_SESSION_|INVITE_CONTEXT_|MFA_RECOVERY_|SUPABASE_SECRET_KEY)/.test(key)) delete raw[key];
    }
    expect(() => loadServerEnv(raw)).toThrow();
    const worker = loadServerEnv({...raw,VOYARA_AI_WORKER_PROCESS:"true"});
    expect(worker.supabaseSecretKey).toBe("");
    expect(Object.keys(worker.sessionKeyRing.keys)).toHaveLength(0);
    expect(Object.keys(worker.inviteContextKeyRing.keys)).toHaveLength(0);
    expect(Object.keys(worker.mfaRecoveryPepperRing.keys)).toHaveLength(0);
    expect(() => encryptWithKeyRing(worker.sessionKeyRing,"not allowed","auth-session")).toThrow();
  });
});
