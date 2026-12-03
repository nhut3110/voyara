import { constantTimeEqualStrings } from "@/server/security/crypto";
import { aiConsentToken, hiddenProviderMetadata, publicSavedAiSettings } from "./provider-privacy";
import "server-only";
import { randomUUID } from "node:crypto";
import { getServerEnv } from "@/server/env";
import {
  getPrivatePgPool,
  withPrivateTransaction,
} from "@/server/db/private-pg";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { validateCustomProviderBaseUrl } from "@/server/ai/provider-url";
import { sanitizeProviderTextOutput } from "@/server/ai/proposal-normalizer";
import { AppError } from "@/server/http/api-response";
import {
  sealAiCredential,
  openAiCredential,
  fingerprintAiCredential,
} from "./credential-envelope";
import { fetchAiProvider } from "./provider-fetch";
import {
  isSuccessfulToolProbe,
  readProbeJson,
} from "@/server/ai/provider-probe";

export interface ResolvedSpaceAiRuntime {
  mode: "inherit" | "custom" | "disabled";
  available: boolean;
  unavailableReason: string | null;
  source: "platform_default" | "space_custom" | null;
  providerRegistryId: string | null;
  providerOrigin: string | null;
  safetyProviderOrigin?: string | null;
  requiredConsentOrigins?: string[];
  baseUrl: string | null;
  modelId: string | null;
  allowEditors: boolean;
  dailyTurnLimit: number;
  credentialVersion: number;
  settingsVersion: number;
  userHasConsent: boolean;
}

export async function resolveSpaceAiStatus(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
}): Promise<ResolvedSpaceAiRuntime> {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  const env = getServerEnv();
  const pool = getPrivatePgPool();

  const settingsRes = await pool.query(
    `SELECT
       mode,
       provider_registry_id,
       base_url,
       selected_model_id,
       allow_editors,
       allow_viewers,
       daily_turn_limit,
       version,
       key_present,
       credential_version
     FROM public.space_ai_settings
     WHERE space_id = $1`,
    [params.spaceId],
  );

  const row = settingsRes.rows[0] as
    | {
        mode: "inherit" | "custom" | "disabled";
        provider_registry_id: string | null;
        base_url: string | null;
        selected_model_id: string | null;
        allow_editors: boolean;
        allow_viewers?: boolean;
        daily_turn_limit: number;
        version: number;
        key_present: boolean;
        credential_version: number;
      }
    | undefined;

  const mode = row?.mode ?? "inherit";
  const allowEditors = Boolean(row?.allow_editors);
  const dailyTurnLimit = Number(row?.daily_turn_limit ?? 100);
  const settingsVersion = Number(row?.version ?? 1);
  const credentialVersion = Number(row?.credential_version ?? 0);

  if (space.role === "viewer" && !row?.allow_viewers) {
    return {
      mode,
      available: false,
      unavailableReason: "ROLE_VIEWER_NO_AI",
      source: null,
      providerRegistryId: null,
      providerOrigin: null,
      baseUrl: null,
      modelId: null,
      allowEditors,
      dailyTurnLimit,
      credentialVersion,
      settingsVersion,
      userHasConsent: false,
    };
  }

  if (space.role === "editor" && !allowEditors) {
    return {
      mode,
      available: false,
      unavailableReason: "EDITOR_AI_NOT_SHARED",
      source: null,
      providerRegistryId: null,
      providerOrigin: null,
      baseUrl: null,
      modelId: null,
      allowEditors,
      dailyTurnLimit,
      credentialVersion,
      settingsVersion,
      userHasConsent: false,
    };
  }

  if (mode === "disabled") {
    return {
      mode: "disabled",
      available: false,
      unavailableReason: "AI_DISABLED_BY_OWNER",
      source: null,
      providerRegistryId: null,
      providerOrigin: null,
      baseUrl: null,
      modelId: null,
      allowEditors,
      dailyTurnLimit,
      credentialVersion,
      settingsVersion,
      userHasConsent: false,
    };
  }

  let source: "platform_default" | "space_custom";
  let baseUrl: string | null = null;
  let modelId: string | null = null;
  let providerRegistryId: string | null = null;

  if (mode === "custom") {
    source = "space_custom";
    if (!row?.key_present || !row.base_url || !row.selected_model_id) {
      return {
        mode: "custom",
        available: false,
        unavailableReason: "CUSTOM_AI_INCOMPLETE",
        source: "space_custom",
        providerRegistryId: row?.provider_registry_id ?? null,
        providerOrigin: null,
        baseUrl: row?.base_url ?? null,
        modelId: row?.selected_model_id ?? null,
        allowEditors,
        dailyTurnLimit,
        credentialVersion,
        settingsVersion,
        userHasConsent: false,
      };
    }
    baseUrl = row.base_url;
    modelId = row.selected_model_id;
    providerRegistryId = row.provider_registry_id;
  } else {
    source = "platform_default";
    if (
      !env.aiDefault.enabled ||
      !env.aiDefault.baseUrl ||
      !env.aiDefault.model
    ) {
      return {
        mode: "inherit",
        available: false,
        unavailableReason: "DEFAULT_AI_UNAVAILABLE",
        source: "platform_default",
        providerRegistryId: env.aiDefault.providerId,
        providerOrigin: null,
        baseUrl: null,
        modelId: null,
        allowEditors,
        dailyTurnLimit,
        credentialVersion,
        settingsVersion,
        userHasConsent: false,
      };
    }
    baseUrl = env.aiDefault.baseUrl;
    modelId = env.aiDefault.model;
    providerRegistryId = env.aiDefault.providerId;
  }

  const providerOrigin = new URL(baseUrl).origin;
  const safetyReady = env.aiDefault.enabled && Boolean(env.aiDefault.apiKey && env.aiDefault.baseUrl && env.aiDefault.model);
  const safetyProviderOrigin = safetyReady ? new URL(env.aiDefault.baseUrl).origin : null;
  const requiredConsentOrigins = [...new Set([providerOrigin, ...(safetyProviderOrigin ? [safetyProviderOrigin] : [])])];
  const consentRes = await pool.query(
    `SELECT provider_origin FROM private.ai_provider_consents
     WHERE user_id = $1 AND space_id = $2 AND provider_origin = ANY($3::text[])`,
    [params.userId, params.spaceId, requiredConsentOrigins],
  );

  return {
    mode,
    available: safetyReady,
    unavailableReason: safetyReady ? null : "AI_SAFETY_UNAVAILABLE",
    source,
    providerRegistryId,
    providerOrigin,
    baseUrl,
    modelId,
    allowEditors,
    dailyTurnLimit,
    credentialVersion,
    settingsVersion,
    safetyProviderOrigin,
    requiredConsentOrigins,
    userHasConsent: consentRes.rowCount === requiredConsentOrigins.length,
  };
}

export async function recordUserAiProviderConsent(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  consentToken: string;
}) {
  await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  const status = await resolveSpaceAiStatus(params);
  const providerOrigin = status.requiredConsentOrigins?.find(origin => constantTimeEqualStrings(aiConsentToken(params,status,origin),params.consentToken));
  if (!providerOrigin) throw new AppError({code:"AI_CONSENT_ORIGIN_CHANGED",message:"Provider vừa thay đổi. Tải lại thông tin trước khi đồng ý.",status:409});
  const pool = getPrivatePgPool();
  await pool.query(
    `INSERT INTO private.ai_provider_consents (
       user_id, space_id, provider_origin, consent_version, consented_at
     ) VALUES ($1, $2, $3, 'v1', now())
     ON CONFLICT (user_id, space_id, provider_origin) DO UPDATE
       SET consented_at = now()`,
    [params.userId, params.spaceId, providerOrigin],
  );
}

export async function testCandidateAiProvider(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  baseUrl: string;
  apiKey: string;
  modelId?: string | null;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  if (space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu space mới có thể kiểm tra cấu hình AI.",
      status: 403,
    });
  }

  const probeBudget = await getPrivatePgPool().query(
    "SELECT allowed FROM private.consume_rate_limit($1,15,60)",
    [`ai-probe:${params.userId}`],
  );
  if (!probeBudget.rows[0]?.allowed)
    throw new AppError({
      code: "RATE_LIMITED",
      message: "Bạn kiểm tra provider quá nhanh. Vui lòng thử lại sau ít giây.",
      status: 429,
      retryAfterSeconds: 60,
    });
  const env = getServerEnv();
  const approved = validateCustomProviderBaseUrl(
    params.baseUrl,
    env.aiRegistry,
  );
  const candidateKey = params.apiKey.trim();
  if (candidateKey.length < 8 || candidateKey.length > 512) {
    throw new AppError({
      code: "AI_INVALID_KEY",
      message: "API key không hợp lệ.",
      status: 422,
    });
  }

  // 1. Fetch /models with no redirects, 8s timeout, <=1 MiB body
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  let modelsJson: unknown;
  try {
    const res = await fetchAiProvider(`${approved.canonicalBaseUrl}/models`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${candidateKey}`,
      },
      redirect: "error",
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (res.status === 401 || res.status === 403) {
      throw new AppError({
        code: "AI_PROVIDER_AUTH_FAILED",
        message: "API key bị từ chối bởi provider (401/403).",
        status: 422,
      });
    }
    if (!res.ok) {
      throw new AppError({
        code: "AI_PROVIDER_ERROR",
        message: `Provider trả mã lỗi ${res.status} khi tải danh sách model.`,
        status: 502,
      });
    }
    modelsJson = await readProbeJson(res, 1_048_576);
    clearTimeout(timer);
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof AppError) throw err;
    throw new AppError({
      code: "AI_PROVIDER_UNREACHABLE",
      message: "Không thể kết nối tới endpoint AI (hoặc bị chặn chuyển hướng).",
      status: 502,
    });
  }

  const rawData = Array.isArray((modelsJson as { data?: unknown })?.data)
    ? ((modelsJson as { data: Array<{ id?: unknown }> }).data ?? [])
    : [];

  const sanitizedModels = rawData
    .map((m) => (typeof m?.id === "string" ? m.id.trim() : ""))
    .filter((id) => id.length > 0 && id.length <= 200 && !/[<>\s]/.test(id))
    .slice(0, 500)
    .filter((id) => sanitizeProviderTextOutput(id, [candidateKey, approved.canonicalBaseUrl]) === id);

  if (sanitizedModels.length === 0) {
    throw new AppError({
      code: "AI_NO_MODELS_RETURNED",
      message: "Provider không trả về model hợp lệ nào.",
      status: 422,
    });
  }

  // 2. If a specific model_id is selected, probe minimal tool-calling capability and issue 10-min proof
  let proofId: string | null = null;
  if (params.modelId?.trim()) {
    const selected = params.modelId.trim();
    if (!sanitizedModels.includes(selected)) {
      throw new AppError({
        code: "AI_MODEL_NOT_FOUND",
        message: "Model đã chọn không nằm trong danh sách của provider.",
        status: 422,
      });
    }

    const probeCtrl = new AbortController();
    const probeTimer = setTimeout(() => probeCtrl.abort(), 30_000);
    try {
      const probeRes = await fetchAiProvider(
        `${approved.canonicalBaseUrl}/chat/completions`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${candidateKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: selected,
            max_tokens: 512,
            stream: false,
            messages: [
              {
                role: "user",
                content: "Gọi hàm get_space_context để kiểm tra kết nối.",
              },
            ],
            tools: [
              {
                type: "function",
                function: {
                  name: "get_space_context",
                  description: "Probe tool support",
                  parameters: {
                    type: "object",
                    properties: {},
                    required: [],
                    additionalProperties: false,
                  },
                },
              },
            ],
            tool_choice: {
              type: "function",
              function: { name: "get_space_context" },
            },
          }),
          redirect: "error",
          signal: probeCtrl.signal,
          cache: "no-store",
        },
      );
      if (!probeRes.ok) {
        throw new AppError({
          code: "AI_TOOL_PROBE_FAILED",
          message:
            "Model không hỗ trợ function/tool calling theo chuẩn OpenAI Chat Completions.",
          status: 422,
        });
      }
      const probeJson = await readProbeJson(probeRes);
      if (!isSuccessfulToolProbe(probeJson))
        throw new AppError({
          code: "AI_TOOL_PROBE_FAILED",
          message:
            "Model có phản hồi nhưng không trả tool call hợp lệ. Hãy chọn model hỗ trợ function calling.",
          status: 422,
        });
      clearTimeout(probeTimer);
    } catch (err) {
      clearTimeout(probeTimer);
      if (err instanceof AppError) throw err;
      throw new AppError({
        code: "AI_TOOL_PROBE_FAILED",
        message: "Kiểm tra hỗ trợ tool calling của model thất bại.",
        status: 422,
      });
    }

    const pool = getPrivatePgPool();
    const ins = await pool.query(
      `INSERT INTO private.ai_connection_proofs (
         space_id,
         actor_user_id,
         provider_registry_id,
         canonical_base_url,
         model_id,
         key_fingerprint,
         expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6, now() + interval '10 minutes')
       RETURNING id`,
      [
        params.spaceId,
        params.userId,
        approved.providerRegistryId,
        approved.canonicalBaseUrl,
        selected,
        fingerprintAiCredential(candidateKey),
      ],
    );
    proofId = ins.rows[0].id as string;
  }

  return {
    provider_registry_id: approved.providerRegistryId,
    models: sanitizedModels,
    proof_id: proofId,
  };
}

export async function saveOwnerSpaceAiSettings(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  input:
    | {
        mode: "inherit" | "disabled";
        allow_editors: boolean;
        allow_viewers?: boolean;
        daily_turn_limit?: number;
        expected_version: number;
      }
    | {
        mode: "custom";
        provider_name?: string;
        profile_id?: string;
        base_url: string;
        api_key: string;
        model_id: string;
        proof_id: string;
        allow_editors: boolean;
        allow_viewers?: boolean;
        daily_turn_limit?: number;
        expected_version: number;
      };
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  if (space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu mới được thay đổi cài đặt AI của space.",
      status: 403,
    });
  }

  const env = getServerEnv();
  const input = params.input;
  const dailyLimit = Math.min(
    Math.max(input.daily_turn_limit ?? 100, 1),
    env.aiLimits.dailyTurnLimitPerSpace,
  );

  if (input.mode !== "custom") {
    return withPrivateTransaction(async (client) => {
      const lockedSpace = await client.query(
        "SELECT owner_id,status FROM public.spaces WHERE id=$1 AND deleted_at IS NULL FOR UPDATE",
        [params.spaceId],
      );
      if (
        lockedSpace.rows[0]?.owner_id !== params.userId ||
        lockedSpace.rows[0]?.status !== "active"
      )
        throw new AppError({
          code: "FORBIDDEN",
          message: "Không có quyền sửa cấu hình AI.",
          status: 403,
        });
      const cur = await client.query(
        `SELECT version FROM public.space_ai_settings WHERE space_id = $1 FOR UPDATE`,
        [params.spaceId],
      );
      const curVer = Number(cur.rows[0]?.version ?? 1);
      if (cur.rowCount === 1 && curVer !== input.expected_version) {
        throw new AppError({
          code: "VERSION_CONFLICT",
          message: "Cài đặt AI vừa được thay đổi. Vui lòng tải lại.",
          status: 409,
        });
      }

      const up = await client.query(
        `INSERT INTO public.space_ai_settings (
           space_id, mode, allow_editors, daily_turn_limit, key_present, version, updated_at
         ) VALUES ($1, $2, $3, $4, false, 1, now())
         ON CONFLICT (space_id) DO UPDATE
           SET mode = $2,
               allow_editors = $3,
               daily_turn_limit = $4,
               key_present = public.space_ai_settings.key_present,
               version = public.space_ai_settings.version + 1,
               updated_at = now()
         RETURNING mode, allow_editors, daily_turn_limit, version, key_present`,
        [params.spaceId, input.mode, input.allow_editors, dailyLimit],
      );
      if (input.allow_viewers !== undefined) await client.query("UPDATE public.space_ai_settings SET allow_viewers=$2 WHERE space_id=$1", [params.spaceId, input.allow_viewers]);
      return up.rows[0];
    });
  }

  const customInput = input;
  const approved = validateCustomProviderBaseUrl(
    customInput.base_url,
    env.aiRegistry,
  );
  const candidateKey = customInput.api_key.trim();

  return withPrivateTransaction(async (client) => {
    const lockedSpace = await client.query(
      "SELECT owner_id,status FROM public.spaces WHERE id=$1 AND deleted_at IS NULL FOR UPDATE",
      [params.spaceId],
    );
    if (
      lockedSpace.rows[0]?.owner_id !== params.userId ||
      lockedSpace.rows[0]?.status !== "active"
    )
      throw new AppError({
        code: "FORBIDDEN",
        message: "Không có quyền sửa cấu hình AI.",
        status: 403,
      });
    const proofRes = await client.query(
      `SELECT *
       FROM private.ai_connection_proofs
       WHERE id = $1
         AND space_id = $2
         AND actor_user_id = $3
         AND expires_at > now()`,
      [customInput.proof_id, params.spaceId, params.userId],
    );
    if (proofRes.rowCount !== 1) {
      throw new AppError({
        code: "AI_PROOF_INVALID_OR_EXPIRED",
        message:
          "Bằng chứng kiểm tra kết nối đã hết hạn (10 phút). Vui lòng bấm Kiểm tra & tải models lại.",
        status: 422,
      });
    }
    const proof = proofRes.rows[0];
    if (
      proof.canonical_base_url !== approved.canonicalBaseUrl ||
      proof.model_id !== customInput.model_id.trim() ||
      proof.key_fingerprint !== fingerprintAiCredential(candidateKey)
    ) {
      throw new AppError({
        code: "AI_PROOF_MISMATCH",
        message:
          "URL, API key hoặc model đã thay đổi sau khi kiểm tra. Vui lòng kiểm tra lại trước khi lưu.",
        status: 422,
      });
    }

    const cur = await client.query(
      `SELECT version FROM public.space_ai_settings WHERE space_id = $1 FOR UPDATE`,
      [params.spaceId],
    );
    if (
      cur.rowCount === 1 &&
      Number(cur.rows[0].version) !== customInput.expected_version
    ) {
      throw new AppError({
        code: "VERSION_CONFLICT",
        message: "Cài đặt AI vừa được cập nhật ở tab khác.",
        status: 409,
      });
    }

    const oldCredRes = await client.query(
      `SELECT vault_secret_id, credential_version
       FROM private.ai_credentials
       WHERE space_id = $1
       FOR UPDATE`,
      [params.spaceId],
    );
    const oldVaultId =
      (oldCredRes.rows[0]?.vault_secret_id as string | null) ?? null;
    const nextCredVersion =
      Number(oldCredRes.rows[0]?.credential_version ?? 0) + 1;

    const secretIns = await client.query(
      `SELECT private.vault_store_secret($1, $2) AS id`,
      [
        sealAiCredential(candidateKey, {
          ownerId: params.userId,
          spaceId: params.spaceId,
          baseUrl: approved.canonicalBaseUrl,
          modelId: customInput.model_id.trim(),
        }),
        `space_ai_${params.spaceId}_v${nextCredVersion}`,
      ],
    );
    const newVaultSecretId = secretIns.rows[0].id as string;

    await client.query(
      `INSERT INTO private.ai_credentials (
         space_id, vault_secret_id, credential_version, created_by, rotated_at
       ) VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (space_id) DO UPDATE
         SET vault_secret_id = $2,
             credential_version = $3,
             created_by = $4,
             rotated_at = now()`,
      [params.spaceId, newVaultSecretId, nextCredVersion, params.userId],
    );

    if (oldVaultId) {
      await client.query(`SELECT private.vault_delete_secret($1)`, [
        oldVaultId,
      ]);
    }

    const up = await client.query(
      `INSERT INTO public.space_ai_settings (
         space_id, mode, provider_registry_id, base_url, selected_model_id,
         allow_editors, daily_turn_limit, last_tested_at, key_present, credential_version, version, updated_at
       ) VALUES ($1, 'custom', $2, $3, $4, $5, $6, now(), true, $7, 1, now())
       ON CONFLICT (space_id) DO UPDATE
         SET mode = 'custom',
             provider_registry_id = $2,
             base_url = $3,
             selected_model_id = $4,
             allow_editors = $5,
             daily_turn_limit = $6,
             last_tested_at = now(),
             key_present = true,
             credential_version = $7,
             version = public.space_ai_settings.version + 1,
             updated_at = now()
       RETURNING mode, provider_registry_id, selected_model_id, allow_editors, daily_turn_limit, last_tested_at, key_present, version`,
      [
        params.spaceId,
        approved.providerRegistryId,
        approved.canonicalBaseUrl,
        customInput.model_id.trim(),
        customInput.allow_editors,
        dailyLimit,
        nextCredVersion,
      ],
    );

    const label = (
      customInput.provider_name?.trim() ||
      `Provider AI · ${customInput.model_id}`
    ).slice(0, 64);
    const currentProfile = await client.query(
      `SELECT id,vault_secret_id FROM private.ai_provider_profiles WHERE space_id=$1 AND owner_id=$2 AND ${customInput.profile_id ? "id=$3::uuid" : "label=$3"} FOR UPDATE`,
      [params.spaceId, params.userId, customInput.profile_id || label],
    );
    if (customInput.profile_id && currentProfile.rowCount !== 1)
      throw new AppError({
        code: "NOT_FOUND",
        message: "Provider không tồn tại.",
        status: 404,
      });
    if (!currentProfile.rowCount) {
      const count = await client.query(
        "SELECT count(*)::int AS n FROM private.ai_provider_profiles WHERE space_id=$1",
        [params.spaceId],
      );
      if (count.rows[0].n >= 10)
        throw new AppError({
          code: "AI_PROVIDER_LIMIT",
          message: "Tối đa 10 provider mỗi space.",
          status: 422,
        });
    }
    const profileSecret = await client.query(
      "SELECT private.vault_store_secret($1,$2) AS id",
      [
        sealAiCredential(candidateKey, {
          ownerId: params.userId,
          spaceId: params.spaceId,
          baseUrl: approved.canonicalBaseUrl,
          modelId: customInput.model_id.trim(),
        }),
        `ai_profile_${params.spaceId}_${randomUUID()}`,
      ],
    );
    if (currentProfile.rowCount) {
      await client.query(
        "UPDATE private.ai_provider_profiles SET label=$1,base_url=$2,model_id=$3,vault_secret_id=$4,updated_at=now() WHERE id=$5",
        [
          label,
          approved.canonicalBaseUrl,
          customInput.model_id.trim(),
          profileSecret.rows[0].id,
          currentProfile.rows[0].id,
        ],
      );
      await client.query("SELECT private.vault_delete_secret($1)", [
        currentProfile.rows[0].vault_secret_id,
      ]);
    } else
      await client.query(
        "INSERT INTO private.ai_provider_profiles(space_id,owner_id,label,base_url,model_id,vault_secret_id) VALUES($1,$2,$3,$4,$5,$6)",
        [
          params.spaceId,
          params.userId,
          label,
          approved.canonicalBaseUrl,
          customInput.model_id.trim(),
          profileSecret.rows[0].id,
        ],
      );

    const activeProfile = await client.query(
      "SELECT id FROM private.ai_provider_profiles WHERE space_id=$1 AND owner_id=$2 AND label=$3",
      [params.spaceId, params.userId, label],
    );
    await client.query(
      "UPDATE public.space_ai_settings SET active_profile_id=$1 WHERE space_id=$2",
      [activeProfile.rows[0].id, params.spaceId],
    );
    await client.query(
      `DELETE FROM private.ai_connection_proofs WHERE id = $1`,
      [customInput.proof_id],
    );

    if (customInput.allow_viewers !== undefined) await client.query("UPDATE public.space_ai_settings SET allow_viewers=$2 WHERE space_id=$1", [params.spaceId, customInput.allow_viewers]);
    const saved = up.rows[0];
    return publicSavedAiSettings(saved,approved.canonicalBaseUrl);
  });
}

export async function getOwnerSpaceAiSettings(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  if (space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu space mới có thể xem cấu hình AI chi tiết.",
      status: 403,
    });
  }

  const env = getServerEnv();
  const pool = getPrivatePgPool();
  const res = await pool.query(
    `SELECT
       mode,
       provider_registry_id,
       base_url,
       selected_model_id,
       allow_editors,
       allow_viewers,
       auto_execute,
       quota_enabled,
       quota_daily_tokens,
       quota_daily_turns,
       daily_turn_limit,
       last_tested_at,
       active_profile_id,
       key_present,
       version
     FROM public.space_ai_settings
     WHERE space_id = $1`,
    [params.spaceId],
  );

  const profiles = await pool.query(
    "SELECT id,label,base_url,model_id,updated_at FROM private.ai_provider_profiles WHERE space_id=$1 AND owner_id=$2 ORDER BY updated_at DESC",
    [params.spaceId, params.userId],
  );
  const row = res.rows[0] ?? null;
  return {
    profiles: profiles.rows.map(p=>({id:p.id,label:hiddenProviderMetadata(p.label,p.base_url),model_id:hiddenProviderMetadata(p.model_id,p.base_url),updated_at:p.updated_at})),
    active_profile_id: row?.active_profile_id ?? null,
    mode:
      (row?.mode as "inherit" | "custom" | "disabled" | undefined) ?? "inherit",
    provider_registry_id: row?.provider_registry_id && row?.base_url ? hiddenProviderMetadata(String(row.provider_registry_id),String(row.base_url)) : null,
    selected_model_id: row?.selected_model_id && row?.base_url ? hiddenProviderMetadata(String(row.selected_model_id),String(row.base_url)) : null,
    allow_editors: Boolean(row?.allow_editors),
    allow_viewers: Boolean(row?.allow_viewers),
    auto_execute: row?.auto_execute !== false,
    quota_enabled: row?.quota_enabled === true,
    quota_daily_tokens: row?.quota_daily_tokens == null ? null : Number(row.quota_daily_tokens),
    quota_daily_turns: row?.quota_daily_turns == null ? null : Number(row.quota_daily_turns),
    daily_turn_limit: Number(row?.daily_turn_limit ?? 100),
    last_tested_at: row?.last_tested_at
      ? new Date(row.last_tested_at as Date).toISOString()
      : null,
    key_present: Boolean(row?.key_present),
    version: Number(row?.version ?? 1),
    platform_default_enabled: env.aiDefault.enabled,
    approved_providers: env.aiRegistry.map((p) => ({
      id: hiddenProviderMetadata(p.id,p.base_url),
      label: hiddenProviderMetadata(p.label ?? p.id,p.base_url),
    })),
  };
}

export async function removeOwnerSpaceAiCredential(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  if (space.role !== "owner") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ chủ sở hữu mới được xóa khóa AI của space.",
      status: 403,
    });
  }

  return withPrivateTransaction(async (client) => {
    const lockedSpace = await client.query(
      "SELECT owner_id,status FROM public.spaces WHERE id=$1 AND deleted_at IS NULL FOR UPDATE",
      [params.spaceId],
    );
    if (
      lockedSpace.rows[0]?.owner_id !== params.userId ||
      lockedSpace.rows[0]?.status !== "active"
    )
      throw new AppError({
        code: "FORBIDDEN",
        message: "Không có quyền sửa cấu hình AI.",
        status: 403,
      });
    const oldCred = await client.query(
      `DELETE FROM private.ai_credentials WHERE space_id = $1 RETURNING vault_secret_id`,
      [params.spaceId],
    );
    if (oldCred.rows[0]?.vault_secret_id) {
      await client.query(`SELECT private.vault_delete_secret($1)`, [
        oldCred.rows[0].vault_secret_id,
      ]);
    }
    const up = await client.query(
      `INSERT INTO public.space_ai_settings (
         space_id, mode, key_present, credential_version, version, updated_at
       ) VALUES ($1, 'disabled', false, 1, 1, now())
       ON CONFLICT (space_id) DO UPDATE
         SET mode = 'disabled',
             key_present = false,
             selected_model_id = NULL,
             base_url = NULL,
             provider_registry_id = NULL,
             credential_version = public.space_ai_settings.credential_version + 1,
             version = public.space_ai_settings.version + 1,
             updated_at = now()
       RETURNING mode, key_present, version`,
      [params.spaceId],
    );
    return up.rows[0];
  });
}

export async function manageOwnerAiProfile(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  profileId: string;
  action: "activate" | "delete";
  expectedVersion: number;
  allowEditors: boolean;
  allowViewers?: boolean;
}) {
  const space = await getAuthorizedSpaceDetail(params);
  if (space.role !== "owner" || space.status !== "active")
    throw new AppError({
      code: "FORBIDDEN",
      message: "Chỉ owner được sửa provider.",
      status: 403,
    });
  const pool = getPrivatePgPool();
  if (params.action === "delete") {
    return withPrivateTransaction(async (client) => {
      const owner = await client.query(
        "SELECT owner_id FROM public.spaces WHERE id=$1 FOR UPDATE",
        [params.spaceId],
      );
      if (owner.rows[0]?.owner_id !== params.userId)
        throw new AppError({
          code: "FORBIDDEN",
          message: "Không có quyền.",
          status: 403,
        });
      const settings = await client.query(
        "SELECT version,active_profile_id FROM public.space_ai_settings WHERE space_id=$1 FOR UPDATE",
        [params.spaceId],
      );
      if (Number(settings.rows[0]?.version ?? 1) !== params.expectedVersion)
        throw new AppError({
          code: "VERSION_CONFLICT",
          message: "Cấu hình vừa đổi. Tải lại và thử lại.",
          status: 409,
        });
      const target=await client.query("SELECT id,base_url FROM private.ai_provider_profiles WHERE id=$1 AND space_id=$2 AND owner_id=$3 FOR UPDATE",[params.profileId,params.spaceId,params.userId]);
      if(!target.rowCount)throw new AppError({code:"NOT_FOUND",message:"Provider không tồn tại.",status:404});
      const endpoint=String(target.rows[0].base_url);
      if (settings.rows[0]?.active_profile_id === params.profileId) {
        const old = await client.query(
          "DELETE FROM private.ai_credentials WHERE space_id=$1 RETURNING vault_secret_id",
          [params.spaceId],
        );
        if (old.rows[0])
          await client.query("SELECT private.vault_delete_secret($1)", [
            old.rows[0].vault_secret_id,
          ]);
        await client.query(
          "UPDATE public.space_ai_settings SET mode='inherit',key_present=false,active_profile_id=NULL,base_url=NULL,selected_model_id=NULL,provider_registry_id=NULL,version=version+1,credential_version=credential_version+1 WHERE space_id=$1",
          [params.spaceId],
        );
      }
      else await client.query("UPDATE public.space_ai_settings SET version=version+1,updated_at=now() WHERE space_id=$1",[params.spaceId]);
      // Fence workers before scrubbing replay data. Keep job/idempotency tombstones:
      // deleting them would allow a retried request to execute financial tools twice.
      // Reservation accounting remains intact; worker recovery settles stranded quotas.
      await client.query(
        "UPDATE private.ai_jobs SET status=CASE WHEN status IN ('queued','running') THEN 'interrupted' ELSE status END,sealed_payload=NULL,key_version=NULL,finished_at=COALESCE(finished_at,now()) WHERE space_id=$1",
        [params.spaceId],
      );
      await client.query(
        `UPDATE private.ai_job_events SET event='{"type":"error","code":"AI_REPLAY_CLEARED","message":"Cấu hình AI đã thay đổi. Kiểm tra lịch sử và khoản chi đã lưu trước khi gửi lại."}'::jsonb WHERE job_id IN (SELECT id FROM private.ai_jobs WHERE space_id=$1)`,
        [params.spaceId],
      );
      await client.query(
        "UPDATE private.idempotency_keys SET response_json=NULL WHERE space_id=$1 AND action='ai_turn'",
        [params.spaceId],
      );
      const realtime = await client.query("SELECT to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL AS ready");
      if (realtime.rows[0]?.ready) await client.query(
        "SELECT realtime.send(jsonb_build_object('job_id',id,'sequence',next_sequence,'event',jsonb_build_object('type','snapshot_required')),'ai-job','voyara-ai:'||space_id::text||':'||user_id::text,true) FROM private.ai_jobs WHERE space_id=$1",
        [params.spaceId],
      );
      const deleted = await client.query(
        "DELETE FROM private.ai_provider_profiles WHERE id=$1 AND space_id=$2 AND owner_id=$3 RETURNING id",
        [params.profileId, params.spaceId, params.userId],
      );
      if (!deleted.rowCount)
        throw new AppError({
          code: "NOT_FOUND",
          message: "Provider không tồn tại.",
          status: 404,
        });
      await client.query("DELETE FROM private.ai_connection_proofs WHERE space_id=$1 AND canonical_base_url=$2",[params.spaceId,endpoint]);
      const origin=new URL(endpoint).origin;
      const remaining=await client.query("SELECT base_url FROM private.ai_provider_profiles WHERE space_id=$1",[params.spaceId]);
      const defaultConfig=getServerEnv().aiDefault;
      const stillUsed=remaining.rows.some(row=>new URL(String(row.base_url)).origin===origin)||(defaultConfig.enabled&&defaultConfig.baseUrl&&new URL(defaultConfig.baseUrl).origin===origin);
      if(!stillUsed)await client.query("DELETE FROM private.ai_provider_consents WHERE space_id=$1 AND provider_origin=$2",[params.spaceId,origin]);
      return { deleted: true };
    });
  }
  const result = await pool.query(
    "SELECT * FROM private.ai_provider_profiles WHERE id=$1 AND space_id=$2 AND owner_id=$3",
    [params.profileId, params.spaceId, params.userId],
  );
  const profile = result.rows[0];
  if (!profile)
    throw new AppError({
      code: "NOT_FOUND",
      message: "Provider không tồn tại.",
      status: 404,
    });
  const secret = await pool.query(
    "SELECT private.vault_read_secret($1) AS secret",
    [profile.vault_secret_id],
  );
  const key = openAiCredential(secret.rows[0].secret, {
    ownerId: params.userId,
    spaceId: params.spaceId,
    baseUrl: profile.base_url,
    modelId: profile.model_id,
  });
  const approved = validateCustomProviderBaseUrl(
    profile.base_url,
    getServerEnv().aiRegistry,
  );
  const proof = await pool.query(
    `INSERT INTO private.ai_connection_proofs(space_id,actor_user_id,provider_registry_id,canonical_base_url,model_id,key_fingerprint,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '1 minute') RETURNING id`,
    [
      params.spaceId,
      params.userId,
      approved.providerRegistryId,
      profile.base_url,
      profile.model_id,
      fingerprintAiCredential(key),
    ],
  );
  return saveOwnerSpaceAiSettings({
    ...params,
    input: {
      mode: "custom",
      profile_id: profile.id,
      provider_name: profile.label,
      base_url: profile.base_url,
      api_key: key,
      model_id: profile.model_id,
      proof_id: proof.rows[0].id,
      allow_editors: params.allowEditors,
      allow_viewers: params.allowViewers,
      expected_version: params.expectedVersion,
    },
  });
}
