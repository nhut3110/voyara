import "server-only";
import { getServerEnv } from "@/server/env";
import { getPrivatePgPool, withPrivateTransaction } from "@/server/db/private-pg";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { validateApprovedProviderBaseUrl } from "@/server/ai/provider-url";
import { sanitizeProviderTextOutput } from "@/server/ai/proposal-normalizer";
import { sha256Hex } from "@/server/security/crypto";
import { AppError } from "@/server/http/api-response";
import { isSuccessfulToolProbe, readProbeJson } from "@/server/ai/provider-probe";

export interface ResolvedSpaceAiRuntime {
  mode: "inherit" | "custom" | "disabled";
  available: boolean;
  unavailableReason: string | null;
  source: "platform_default" | "space_custom" | null;
  providerRegistryId: string | null;
  providerOrigin: string | null;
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
       daily_turn_limit,
       version,
       key_present,
       credential_version
     FROM public.space_ai_settings
     WHERE space_id = $1`,
    [params.spaceId]
  );

  const row = settingsRes.rows[0] as
    | {
        mode: "inherit" | "custom" | "disabled";
        provider_registry_id: string | null;
        base_url: string | null;
        selected_model_id: string | null;
        allow_editors: boolean;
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

  if (space.role === "viewer") {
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
    if (!env.aiDefault.enabled || !env.aiDefault.baseUrl || !env.aiDefault.model) {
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
  const consentRes = await pool.query(
    `SELECT 1 FROM private.ai_provider_consents
     WHERE user_id = $1 AND space_id = $2 AND provider_origin = $3`,
    [params.userId, params.spaceId, providerOrigin]
  );

  return {
    mode,
    available: true,
    unavailableReason: null,
    source,
    providerRegistryId,
    providerOrigin,
    baseUrl,
    modelId,
    allowEditors,
    dailyTurnLimit,
    credentialVersion,
    settingsVersion,
    userHasConsent: consentRes.rowCount === 1,
  };
}

export async function recordUserAiProviderConsent(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  providerOrigin: string;
}) {
  await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  const pool = getPrivatePgPool();
  await pool.query(
    `INSERT INTO private.ai_provider_consents (
       user_id, space_id, provider_origin, consent_version, consented_at
     ) VALUES ($1, $2, $3, 'v1', now())
     ON CONFLICT (user_id, space_id, provider_origin) DO UPDATE
       SET consented_at = now()`,
    [params.userId, params.spaceId, params.providerOrigin]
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

  const env = getServerEnv();
  const approved = validateApprovedProviderBaseUrl(
    params.baseUrl,
    env.aiRegistry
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
    const res = await fetch(`${approved.canonicalBaseUrl}/models`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${candidateKey}`,
      },
      redirect: "error",
      signal: ctrl.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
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
    const text = await res.text();
    if (Buffer.byteLength(text, "utf8") > 1_048_576) {
      throw new AppError({
        code: "AI_PROVIDER_RESPONSE_TOO_LARGE",
        message: "Danh sách model từ provider vượt giới hạn 1 MiB.",
        status: 502,
      });
    }
    modelsJson = JSON.parse(text);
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
    .filter(
      (id) =>
        id.length > 0 &&
        id.length <= 200 &&
        !/[<>\s]/.test(id)
    )
    .slice(0, 500)
    .map((id) => sanitizeProviderTextOutput(id, [candidateKey]));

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
    const probeTimer = setTimeout(() => probeCtrl.abort(), 12_000);
    try {
      const probeRes = await fetch(
        `${approved.canonicalBaseUrl}/chat/completions`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${candidateKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: selected,
            max_tokens: 64,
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
            tool_choice: { type: "function", function: { name: "get_space_context" } },
          }),
          redirect: "error",
          signal: probeCtrl.signal,
          cache: "no-store",
        }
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
      if (!isSuccessfulToolProbe(probeJson)) throw new AppError({ code: "AI_TOOL_PROBE_FAILED", message: "Model có phản hồi nhưng không trả tool call hợp lệ. Hãy chọn model hỗ trợ function calling.", status: 422 });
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
        sha256Hex(candidateKey),
      ]
    );
    proofId = ins.rows[0].id as string;
  }

  return {
    provider_registry_id: approved.providerRegistryId,
    canonical_base_url: approved.canonicalBaseUrl,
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
        daily_turn_limit?: number;
        expected_version: number;
      }
    | {
        mode: "custom";
        base_url: string;
        api_key: string;
        model_id: string;
        proof_id: string;
        allow_editors: boolean;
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
    env.aiLimits.dailyTurnLimitPerSpace
  );

  if (input.mode !== "custom") {
    return withPrivateTransaction(async (client) => {
      const cur = await client.query(
        `SELECT version FROM public.space_ai_settings WHERE space_id = $1 FOR UPDATE`,
        [params.spaceId]
      );
      const curVer = Number(cur.rows[0]?.version ?? 1);
      if (cur.rowCount === 1 && curVer !== input.expected_version) {
        throw new AppError({
          code: "VERSION_CONFLICT",
          message: "Cài đặt AI vừa được thay đổi. Vui lòng tải lại.",
          status: 409,
        });
      }

      if (input.mode === "disabled") {
        const oldCred = await client.query(
          `DELETE FROM private.ai_credentials WHERE space_id = $1 RETURNING vault_secret_id`,
          [params.spaceId]
        );
        if (oldCred.rows[0]?.vault_secret_id) {
          await client.query(`SELECT private.vault_delete_secret($1)`, [
            oldCred.rows[0].vault_secret_id,
          ]);
        }
      }

      const up = await client.query(
        `INSERT INTO public.space_ai_settings (
           space_id, mode, allow_editors, daily_turn_limit, key_present, version, updated_at
         ) VALUES ($1, $2, $3, $4, false, 1, now())
         ON CONFLICT (space_id) DO UPDATE
           SET mode = $2,
               allow_editors = $3,
               daily_turn_limit = $4,
               key_present = CASE WHEN $2 = 'disabled' THEN false ELSE public.space_ai_settings.key_present END,
               version = public.space_ai_settings.version + 1,
               updated_at = now()
         RETURNING mode, allow_editors, daily_turn_limit, version, key_present`,
        [params.spaceId, input.mode, input.allow_editors, dailyLimit]
      );
      return up.rows[0];
    });
  }

  const customInput = input;
  const approved = validateApprovedProviderBaseUrl(
    customInput.base_url,
    env.aiRegistry
  );
  const candidateKey = customInput.api_key.trim();

  return withPrivateTransaction(async (client) => {
    const proofRes = await client.query(
      `SELECT *
       FROM private.ai_connection_proofs
       WHERE id = $1
         AND space_id = $2
         AND actor_user_id = $3
         AND expires_at > now()`,
      [customInput.proof_id, params.spaceId, params.userId]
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
      proof.key_fingerprint !== sha256Hex(candidateKey)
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
      [params.spaceId]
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
      [params.spaceId]
    );
    const oldVaultId = (oldCredRes.rows[0]?.vault_secret_id as string | null) ?? null;
    const nextCredVersion = Number(oldCredRes.rows[0]?.credential_version ?? 0) + 1;

    const secretIns = await client.query(
      `SELECT private.vault_store_secret($1, $2) AS id`,
      [candidateKey, `space_ai_${params.spaceId}_v${nextCredVersion}`]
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
      [params.spaceId, newVaultSecretId, nextCredVersion, params.userId]
    );

    if (oldVaultId) {
      await client.query(`SELECT private.vault_delete_secret($1)`, [oldVaultId]);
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
       RETURNING mode, provider_registry_id, base_url, selected_model_id, allow_editors, daily_turn_limit, last_tested_at, key_present, version`,
      [
        params.spaceId,
        approved.providerRegistryId,
        approved.canonicalBaseUrl,
        customInput.model_id.trim(),
        customInput.allow_editors,
        dailyLimit,
        nextCredVersion,
      ]
    );

    await client.query(`DELETE FROM private.ai_connection_proofs WHERE id = $1`, [
      customInput.proof_id,
    ]);

    return up.rows[0];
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
       auto_execute,
       quota_enabled,
       quota_daily_tokens,
       daily_turn_limit,
       last_tested_at,
       key_present,
       version
     FROM public.space_ai_settings
     WHERE space_id = $1`,
    [params.spaceId]
  );

  const row = res.rows[0] ?? null;
  return {
    mode: (row?.mode as "inherit" | "custom" | "disabled" | undefined) ?? "inherit",
    provider_registry_id: (row?.provider_registry_id as string | null) ?? null,
    base_url: (row?.base_url as string | null) ?? null,
    selected_model_id: (row?.selected_model_id as string | null) ?? null,
    allow_editors: Boolean(row?.allow_editors),
    auto_execute: row?.auto_execute === true,
    quota_enabled: row?.quota_enabled === true,
    quota_daily_tokens: Number(row?.quota_daily_tokens ?? env.aiLimits.dailyTokenLimitPerSpace),
    daily_turn_limit: Number(row?.daily_turn_limit ?? 100),
    last_tested_at: row?.last_tested_at
      ? new Date(row.last_tested_at as Date).toISOString()
      : null,
    key_present: Boolean(row?.key_present),
    version: Number(row?.version ?? 1),
    platform_default_enabled: env.aiDefault.enabled,
    approved_providers: env.aiRegistry.map((p) => ({
      id: p.id,
      label: p.label ?? p.id,
      base_url: p.base_url,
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
    const oldCred = await client.query(
      `DELETE FROM private.ai_credentials WHERE space_id = $1 RETURNING vault_secret_id`,
      [params.spaceId]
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
      [params.spaceId]
    );
    return up.rows[0];
  });
}
