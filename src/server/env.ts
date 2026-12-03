import "server-only";
import { z } from "zod";
import type { KeyRing } from "@/server/security/crypto";
import { isLocalDevelopmentProvider, validateApprovedProviderBaseUrl } from "@/server/ai/provider-url";

export interface PublicEnv {
  appName: string;
  appEnv: "development" | "preview" | "production" | "test";
  apiBasePath: string;
  turnstileSiteKey: string | null;
}

export interface ProviderRegistryItem {
  id: string;
  base_url: string;
  label?: string;
}

export interface ServerEnv {
  appEnv: "development" | "preview" | "production" | "test";
  appOrigin: string;
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabaseSecretKey: string;
  databaseUrl: string | null;
  authEnabledProviders: readonly ["google"];
  sessionKeyRing: KeyRing;
  inviteContextKeyRing: KeyRing;
  mfaRecoveryPepperRing: KeyRing;
  cursorSigningKey: Buffer;
  turnstileSecretKey: string | null;
  fx: {
    provider: "frankfurter_v2";
    baseUrl: "https://api.frankfurter.dev/v2";
    cacheTtlSeconds: number;
    requestTimeoutMs: number;
  };
  storage: {
    imagesBucket: string;
    quarantineBucket: string;
  };
  aiRegistry: ProviderRegistryItem[];
  aiDefault: {
    enabled: boolean;
    providerId: string;
    baseUrl: string;
    apiKey: string | null;
    model: string | null;
    configVersion: string;
    allowedEnvironments: string[];
    dataPolicy: string;
    maxRequestsPerMinute: number;
  };
  aiLimits: {
    freeDailyTurnLimitPerUser: number;
    defaultDailyTokenLimit: number;
    defaultMaxConcurrentRequests: number;
    dailyTurnLimitPerUserSpace: number;
    dailyTurnLimitPerSpace: number;
    dailyTokenLimitPerSpace: number;
    maxConcurrentTurnsPerUser: number;
    maxConcurrentTurnsPerSpace: number;
    maxOutputTokens: number;
    providerTimeoutMs: number;
    turnTimeoutMs: number;
  };
  googleSheets: {
    enabled: boolean;
    clientId: string | null;
    clientSecret: string | null;
    redirectUri: string;
    pickerApiKey: string | null;
    pickerAppId: string | null;
    workerSecret: string | null;
    sweepIntervalSeconds: number;
    batchRows: number;
    maxPayloadBytes: number;
    workerBudgetSeconds: number;
    googleTimeoutSeconds: number;
    leaseSeconds: number;
    maxConcurrentConnections: number;
    maxAttempts: number;
    maxActiveRows: number;
    readsPerMinuteProject: number;
    writesPerMinuteProject: number;
    readsPerMinuteGoogleUser: number;
    writesPerMinuteGoogleUser: number;
  };
}

function decodeExact32ByteBase64(value: string, label: string): Buffer {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`${label} is empty; expected base64-encoded 32 bytes`);
  }
  const buf = Buffer.from(trimmed, "base64");
  if (buf.byteLength !== 32) {
    throw new Error(
      `${label} decoded to ${buf.byteLength} bytes; expected exactly 32 bytes`
    );
  }
  return buf;
}

function parseKeyRingJson(
  rawJson: string | undefined,
  activeVersion: string | undefined,
  label: string
): KeyRing {
  if (!activeVersion?.trim()) {
    throw new Error(`${label}: active version is required`);
  }
  if (!rawJson?.trim()) {
    throw new Error(`${label}: JSON key ring is required`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error(`${label}: invalid JSON`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${label}: expected JSON object mapping version -> base64 key`);
  }
  const keys: Record<string, Buffer> = {};
  for (const [ver, b64] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof b64 !== "string") {
      throw new Error(`${label}[${ver}]: expected base64 string`);
    }
    keys[ver] = decodeExact32ByteBase64(b64, `${label}[${ver}]`);
  }
  if (!keys[activeVersion.trim()]) {
    throw new Error(
      `${label}: active version '${activeVersion.trim()}' does not exist in key ring`
    );
  }
  return {
    activeVersion: activeVersion.trim(),
    keys,
  };
}

export function loadPublicEnv(
  raw: Record<string, string | undefined> = process.env
): PublicEnv {
  const appEnvSchema = z
    .enum(["development", "preview", "production", "test"])
    .default("development");
  return {
    appName: raw.NEXT_PUBLIC_APP_NAME?.trim() || "Voyara",
    appEnv: appEnvSchema.parse(raw.NEXT_PUBLIC_APP_ENV?.trim() || "development"),
    apiBasePath: raw.NEXT_PUBLIC_API_BASE_PATH?.trim() || "/api/v1",
    turnstileSiteKey: raw.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || null,
  };
}

function parseOriginStrict(
  rawOrigin: string | undefined,
  appEnv: "development" | "preview" | "production" | "test"
): string {
  if (!rawOrigin?.trim()) {
    throw new Error("APP_ORIGIN is required");
  }
  let url: URL;
  try {
    url = new URL(rawOrigin.trim());
  } catch {
    throw new Error("APP_ORIGIN must be a valid URL origin");
  }
  if (
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== "" ||
    url.username !== "" ||
    url.password !== "" ||
    rawOrigin.trim().endsWith("/")
  ) {
    throw new Error("APP_ORIGIN must be an exact origin with no path, query, or trailing slash");
  }
  if (appEnv === "production" || appEnv === "preview") {
    if (url.protocol !== "https:") {
      throw new Error("APP_ORIGIN must use HTTPS in preview/production");
    }
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      throw new Error("APP_ORIGIN cannot be localhost in preview/production");
    }
  } else if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("APP_ORIGIN must use http or https in development/test");
  }
  return url.origin;
}

function parsePosInt(
  rawVal: string | undefined,
  fallback: number,
  min: number,
  max: number,
  name: string
): number {
  const str = rawVal?.trim();
  const val = str ? Number(str) : fallback;
  if (!Number.isInteger(val) || val < min || val > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return val;
}

export function validateAiDefaultReadiness(
  raw: Record<string, string | undefined> = process.env
): { ready: boolean; reason: string | null } {
  const enabled = raw.AI_DEFAULT_ENABLED?.trim() === "true";
  if (!enabled) {
    return { ready: false, reason: "AI_DEFAULT_DISABLED" };
  }
  const providerId = raw.AI_DEFAULT_PROVIDER_ID?.trim();
  const baseUrl = raw.AI_DEFAULT_BASE_URL?.trim();
  const apiKey = raw.AI_DEFAULT_API_KEY?.trim();
  const model = raw.AI_DEFAULT_MODEL?.trim();
  const configVersion = raw.AI_DEFAULT_CONFIG_VERSION?.trim();
  if (!providerId || !baseUrl || !apiKey || !model || !configVersion) {
    return { ready: false, reason: "AI_DEFAULT_INCOMPLETE_CONFIG" };
  }
  let registry: ProviderRegistryItem[] = [];
  try {
    registry = JSON.parse(raw.AI_PROVIDER_REGISTRY_JSON || "[]");
  } catch {
    return { ready: false, reason: "AI_REGISTRY_INVALID_JSON" };
  }
  try {
    const matched = isLocalDevelopmentProvider(baseUrl, raw)
      ? { providerRegistryId: "local-development" }
      : validateApprovedProviderBaseUrl(baseUrl, registry);
    if (matched.providerRegistryId !== providerId) {
      return { ready: false, reason: "AI_DEFAULT_PROVIDER_ID_MISMATCH" };
    }
  } catch {
    return { ready: false, reason: "AI_DEFAULT_ENDPOINT_NOT_APPROVED" };
  }
  const appEnv = raw.APP_ENV?.trim() || "development";
  const allowedEnvs = (
    raw.AI_DEFAULT_ALLOWED_ENVIRONMENTS?.trim() || "development,preview,production,test"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!allowedEnvs.includes(appEnv)) {
    return { ready: false, reason: "AI_DEFAULT_ENV_NOT_ALLOWED" };
  }
  return { ready: true, reason: null };
}

export function loadServerEnv(
  raw: Record<string, string | undefined> = process.env
): ServerEnv {
  const appEnv = z
    .enum(["development", "preview", "production", "test"])
    .parse(raw.APP_ENV?.trim() || "development");

  const appOrigin = parseOriginStrict(raw.APP_ORIGIN, appEnv);

  const supabaseUrl = raw.SUPABASE_URL?.trim();
  if (!supabaseUrl || !supabaseUrl.startsWith("http")) {
    throw new Error("SUPABASE_URL is required");
  }
  const supabasePublishableKey =
    raw.SUPABASE_PUBLISHABLE_KEY?.trim() || raw.SUPABASE_ANON_KEY?.trim();
  const workerOnly = raw.VOYARA_AI_WORKER_PROCESS === "true";
  const unavailableRing: KeyRing = { activeVersion: "unavailable-worker-purpose", keys: {} };
  const supabaseSecretKey =
    raw.SUPABASE_SECRET_KEY?.trim() || raw.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabasePublishableKey) {
    throw new Error("SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY) is required");
  }
  if (!supabaseSecretKey && !workerOnly) {
    throw new Error("SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is required");
  }

  const providersRaw = (raw.AUTH_ENABLED_PROVIDERS?.trim() || "google")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (providersRaw.length !== 1 || providersRaw[0] !== "google") {
    throw new Error(
      "V1 authentication permits only AUTH_ENABLED_PROVIDERS=google"
    );
  }

  const sessionKeyRing = workerOnly ? unavailableRing : parseKeyRingJson(
    raw.AUTH_SESSION_ENCRYPTION_KEYS_JSON,
    raw.AUTH_SESSION_ACTIVE_KEY_VERSION,
    "AUTH_SESSION_ENCRYPTION_KEYS_JSON"
  );
  const inviteContextKeyRing = workerOnly ? unavailableRing : parseKeyRingJson(
    raw.INVITE_CONTEXT_ENCRYPTION_KEYS_JSON,
    raw.INVITE_CONTEXT_ACTIVE_KEY_VERSION,
    "INVITE_CONTEXT_ENCRYPTION_KEYS_JSON"
  );
  const mfaRecoveryPepperRing = workerOnly ? unavailableRing : parseKeyRingJson(
    raw.MFA_RECOVERY_PEPPERS_JSON,
    raw.MFA_RECOVERY_ACTIVE_PEPPER_VERSION,
    "MFA_RECOVERY_PEPPERS_JSON"
  );
  const cursorSigningKey = decodeExact32ByteBase64(
    raw.CURSOR_SIGNING_KEY_BASE64 || "",
    "CURSOR_SIGNING_KEY_BASE64"
  );

  // Enforce independent cryptographic key material across purpose-specific rings
  const seenHex = new Set<string>();
  if (!workerOnly) for (const [purpose, buf] of [
    ["session", sessionKeyRing.keys[sessionKeyRing.activeVersion]!],
    ["invite_context", inviteContextKeyRing.keys[inviteContextKeyRing.activeVersion]!],
    ["mfa_recovery", mfaRecoveryPepperRing.keys[mfaRecoveryPepperRing.activeVersion]!],
    ["cursor_signing", cursorSigningKey],
  ] as const) {
    const hex = buf.toString("hex");
    if (seenHex.has(hex)) {
      throw new Error(
        `Application secret keys must be independent across purposes (collision at ${purpose})`
      );
    }
    seenHex.add(hex);
  }

  const fxProvider = raw.FX_PROVIDER?.trim() || "frankfurter_v2";
  const fxBaseUrl = raw.FX_BASE_URL?.trim() || "https://api.frankfurter.dev/v2";
  if (fxProvider !== "frankfurter_v2" || fxBaseUrl !== "https://api.frankfurter.dev/v2") {
    throw new Error("FX_PROVIDER and FX_BASE_URL must match fixed approved Frankfurter v2");
  }

  let aiRegistry: ProviderRegistryItem[] = [];
  if (raw.AI_PROVIDER_REGISTRY_JSON?.trim()) {
    const parsed = JSON.parse(raw.AI_PROVIDER_REGISTRY_JSON) as unknown;
    if (!Array.isArray(parsed)) {
      throw new Error("AI_PROVIDER_REGISTRY_JSON must be a JSON array");
    }
    aiRegistry = parsed.map((entry) => {
      const obj = entry as Record<string, unknown>;
      if (typeof obj.id !== "string" || typeof obj.base_url !== "string") {
        throw new Error("Invalid entry in AI_PROVIDER_REGISTRY_JSON");
      }
      return {
        id: obj.id.trim(),
        base_url: obj.base_url.trim().replace(/\/+$/, ""),
        label: typeof obj.label === "string" ? obj.label : undefined,
      };
    });
  }

  const aiReadiness = validateAiDefaultReadiness(raw);
  const aiDefaultRequested = raw.AI_DEFAULT_ENABLED?.trim() === "true";

  const sheetsEnabled = raw.GOOGLE_SHEETS_ENABLED?.trim() === "true";
  if (sheetsEnabled) {
    if (
      !raw.GOOGLE_SHEETS_CLIENT_ID?.trim() ||
      !raw.GOOGLE_SHEETS_CLIENT_SECRET?.trim() ||
      !raw.GOOGLE_SHEETS_REDIRECT_URI?.trim() ||
      !raw.SHEETS_SYNC_WORKER_SECRET?.trim() ||
      raw.SHEETS_SYNC_WORKER_SECRET.trim().length < 32
    ) {
      throw new Error(
        "GOOGLE_SHEETS_ENABLED=true requires GOOGLE_SHEETS_CLIENT_ID, CLIENT_SECRET, REDIRECT_URI, and >=32 char SHEETS_SYNC_WORKER_SECRET"
      );
    }
  }

  return {
    appEnv,
    appOrigin,
    supabaseUrl,
    supabasePublishableKey,
    supabaseSecretKey: supabaseSecretKey || "",
    databaseUrl: raw.DATABASE_URL?.trim() || null,
    authEnabledProviders: ["google"],
    sessionKeyRing,
    inviteContextKeyRing,
    mfaRecoveryPepperRing,
    cursorSigningKey,
    turnstileSecretKey: raw.TURNSTILE_SECRET_KEY?.trim() || null,
    fx: {
      provider: "frankfurter_v2",
      baseUrl: "https://api.frankfurter.dev/v2",
      cacheTtlSeconds: parsePosInt(
        raw.FX_CACHE_TTL_SECONDS,
        3600,
        60,
        86_400,
        "FX_CACHE_TTL_SECONDS"
      ),
      requestTimeoutMs: parsePosInt(
        raw.FX_REQUEST_TIMEOUT_MS,
        5000,
        1000,
        15_000,
        "FX_REQUEST_TIMEOUT_MS"
      ),
    },
    storage: {
      imagesBucket: raw.STORAGE_IMAGES_BUCKET?.trim() || "voyara-images",
      quarantineBucket:
        raw.STORAGE_QUARANTINE_BUCKET?.trim() || "voyara-quarantine",
    },
    aiRegistry,
    aiDefault: {
      enabled: aiDefaultRequested && aiReadiness.ready,
      providerId: raw.AI_DEFAULT_PROVIDER_ID?.trim() || "openai",
      baseUrl: (raw.AI_DEFAULT_BASE_URL?.trim() || "").replace(/\/+$/, ""),
      apiKey: aiDefaultRequested && aiReadiness.ready ? raw.AI_DEFAULT_API_KEY!.trim() : null,
      model: aiDefaultRequested && aiReadiness.ready ? raw.AI_DEFAULT_MODEL!.trim() : null,
      configVersion: raw.AI_DEFAULT_CONFIG_VERSION?.trim() || "v1",
      allowedEnvironments: (
        raw.AI_DEFAULT_ALLOWED_ENVIRONMENTS?.trim() ||
        "development,preview,production,test"
      )
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      dataPolicy: raw.AI_DEFAULT_DATA_POLICY?.trim() || "standard",
      maxRequestsPerMinute: parsePosInt(
        raw.AI_DEFAULT_MAX_REQUESTS_PER_MINUTE,
        30,
        1,
        600,
        "AI_DEFAULT_MAX_REQUESTS_PER_MINUTE"
      ),
    },
    aiLimits: {
      freeDailyTurnLimitPerUser: parsePosInt(
        raw.AI_FREE_DAILY_TURN_LIMIT_PER_USER,
        30,
        1,
        100,
        "AI_FREE_DAILY_TURN_LIMIT_PER_USER"
      ),
      defaultDailyTokenLimit: parsePosInt(
        raw.AI_DEFAULT_DAILY_TOKEN_LIMIT,
        1_000_000,
        1000,
        50_000_000,
        "AI_DEFAULT_DAILY_TOKEN_LIMIT"
      ),
      defaultMaxConcurrentRequests: parsePosInt(
        raw.AI_DEFAULT_MAX_CONCURRENT_REQUESTS,
        10,
        1,
        100,
        "AI_DEFAULT_MAX_CONCURRENT_REQUESTS"
      ),
      dailyTurnLimitPerUserSpace: parsePosInt(
        raw.AI_DAILY_TURN_LIMIT_PER_USER_SPACE,
        30,
        1,
        100,
        "AI_DAILY_TURN_LIMIT_PER_USER_SPACE"
      ),
      dailyTurnLimitPerSpace: parsePosInt(
        raw.AI_DAILY_TURN_LIMIT_PER_SPACE,
        100,
        1,
        500,
        "AI_DAILY_TURN_LIMIT_PER_SPACE"
      ),
      dailyTokenLimitPerSpace: parsePosInt(
        raw.AI_DAILY_TOKEN_LIMIT_PER_SPACE,
        100_000,
        1000,
        5_000_000,
        "AI_DAILY_TOKEN_LIMIT_PER_SPACE"
      ),
      maxConcurrentTurnsPerUser: parsePosInt(
        raw.AI_MAX_CONCURRENT_TURNS_PER_USER,
        1,
        1,
        5,
        "AI_MAX_CONCURRENT_TURNS_PER_USER"
      ),
      maxConcurrentTurnsPerSpace: parsePosInt(
        raw.AI_MAX_CONCURRENT_TURNS_PER_SPACE,
        3,
        1,
        10,
        "AI_MAX_CONCURRENT_TURNS_PER_SPACE"
      ),
      maxOutputTokens: parsePosInt(
        raw.AI_MAX_OUTPUT_TOKENS,
        1500,
        100,
        4000,
        "AI_MAX_OUTPUT_TOKENS"
      ),
      providerTimeoutMs: parsePosInt(
        raw.VOYARA_AI_WORKER_PROCESS === "true" ? raw.AI_WORKER_PROVIDER_TIMEOUT_MS : raw.AI_PROVIDER_TIMEOUT_MS,
        60_000,
        2000,
        raw.VOYARA_AI_WORKER_PROCESS === "true" ? 600_000 : 120_000,
        "AI_PROVIDER_TIMEOUT_MS"
      ),
      turnTimeoutMs: parsePosInt(
        raw.VOYARA_AI_WORKER_PROCESS === "true" ? raw.AI_WORKER_TURN_TIMEOUT_MS : raw.AI_TURN_TIMEOUT_MS,
        150_000,
        5000,
        raw.VOYARA_AI_WORKER_PROCESS === "true" ? 1_800_000 : 240_000,
        "AI_TURN_TIMEOUT_MS"
      ),
    },
    googleSheets: {
      enabled: sheetsEnabled,
      clientId: raw.GOOGLE_SHEETS_CLIENT_ID?.trim() || null,
      clientSecret: raw.GOOGLE_SHEETS_CLIENT_SECRET?.trim() || null,
      redirectUri:
        raw.GOOGLE_SHEETS_REDIRECT_URI?.trim() ||
        `${appOrigin}/api/v1/integrations/google-sheets/callback`,
      pickerApiKey: raw.GOOGLE_PICKER_API_KEY?.trim() || null,
      pickerAppId: raw.GOOGLE_PICKER_APP_ID?.trim() || null,
      workerSecret: raw.SHEETS_SYNC_WORKER_SECRET?.trim() || null,
      sweepIntervalSeconds: parsePosInt(
        raw.SHEETS_SYNC_SWEEP_INTERVAL_SECONDS,
        60,
        30,
        3600,
        "SHEETS_SYNC_SWEEP_INTERVAL_SECONDS"
      ),
      batchRows: parsePosInt(
        raw.SHEETS_SYNC_BATCH_ROWS,
        200,
        1,
        500,
        "SHEETS_SYNC_BATCH_ROWS"
      ),
      maxPayloadBytes: parsePosInt(
        raw.SHEETS_SYNC_MAX_PAYLOAD_BYTES,
        1_048_576,
        65_536,
        2_097_152,
        "SHEETS_SYNC_MAX_PAYLOAD_BYTES"
      ),
      workerBudgetSeconds: parsePosInt(
        raw.SHEETS_SYNC_WORKER_BUDGET_SECONDS,
        30,
        5,
        60,
        "SHEETS_SYNC_WORKER_BUDGET_SECONDS"
      ),
      googleTimeoutSeconds: parsePosInt(
        raw.SHEETS_SYNC_GOOGLE_TIMEOUT_SECONDS,
        20,
        3,
        45,
        "SHEETS_SYNC_GOOGLE_TIMEOUT_SECONDS"
      ),
      leaseSeconds: parsePosInt(
        raw.SHEETS_SYNC_LEASE_SECONDS,
        90,
        30,
        600,
        "SHEETS_SYNC_LEASE_SECONDS"
      ),
      maxConcurrentConnections: parsePosInt(
        raw.SHEETS_SYNC_MAX_CONCURRENT_CONNECTIONS,
        3,
        1,
        20,
        "SHEETS_SYNC_MAX_CONCURRENT_CONNECTIONS"
      ),
      maxAttempts: parsePosInt(
        raw.SHEETS_SYNC_MAX_ATTEMPTS,
        10,
        1,
        20,
        "SHEETS_SYNC_MAX_ATTEMPTS"
      ),
      maxActiveRows: parsePosInt(
        raw.SHEETS_SYNC_MAX_ACTIVE_ROWS,
        50_000,
        100,
        50_000,
        "SHEETS_SYNC_MAX_ACTIVE_ROWS"
      ),
      readsPerMinuteProject: parsePosInt(
        raw.SHEETS_SYNC_READS_PER_MINUTE_PROJECT,
        240,
        10,
        300,
        "SHEETS_SYNC_READS_PER_MINUTE_PROJECT"
      ),
      writesPerMinuteProject: parsePosInt(
        raw.SHEETS_SYNC_WRITES_PER_MINUTE_PROJECT,
        240,
        10,
        300,
        "SHEETS_SYNC_WRITES_PER_MINUTE_PROJECT"
      ),
      readsPerMinuteGoogleUser: parsePosInt(
        raw.SHEETS_SYNC_READS_PER_MINUTE_GOOGLE_USER,
        48,
        5,
        60,
        "SHEETS_SYNC_READS_PER_MINUTE_GOOGLE_USER"
      ),
      writesPerMinuteGoogleUser: parsePosInt(
        raw.SHEETS_SYNC_WRITES_PER_MINUTE_GOOGLE_USER,
        48,
        5,
        60,
        "SHEETS_SYNC_WRITES_PER_MINUTE_GOOGLE_USER"
      ),
    },
  };
}

let cachedServerEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  // Next reloads .env.local in development; do not retain stale feature/model configuration.
  if (process.env.NODE_ENV === "development") return loadServerEnv(process.env);
  if (!cachedServerEnv) {
    cachedServerEnv = loadServerEnv(process.env);
  }
  return cachedServerEnv;
}
