import "server-only";
import { AppError } from "@/server/http/api-response";
import { getServerEnv } from "@/server/env";
import type { AuthTokenPair, TrustedAuthIdentity } from "@/server/auth/identity";
import { googleAuthAdapter } from "@/server/auth/providers/google";

export interface AuthProviderDescriptor {
  id: string;
  label: string;
}

export interface AuthStartContext {
  intent: "sign_in" | "reauth";
  returnPath?: string | null;
  currentSessionHash?: string | null;
  expectedUserId?: string | null;
  expectedProviderSub?: string | null;
  requestOrigin: string;
}

export interface AuthCallbackContext {
  code: string;
  state: string;
  browserNonce: string;
}

export interface AuthCallbackResult {
  identity: TrustedAuthIdentity;
  tokens: AuthTokenPair;
  intent: "sign_in" | "reauth";
  returnPath: string;
  sessionHashToUpgrade: string | null;
}

export interface AuthProviderAdapter {
  readonly id: string;
  readonly label: string;
  start(ctx: AuthStartContext): Promise<{
    authorizeUrl: string;
    browserNonce: string;
  }>;
  completeCallback(ctx: AuthCallbackContext): Promise<AuthCallbackResult>;
}

export function createProviderRegistry(
  adapters: readonly AuthProviderAdapter[],
  enabledIds: readonly string[]
) {
  const enabledSet = new Set(enabledIds.map((id) => id.toLowerCase()));
  const map = new Map<string, AuthProviderAdapter>();
  for (const a of adapters) {
    if (enabledSet.has(a.id.toLowerCase())) {
      map.set(a.id.toLowerCase(), a);
    }
  }

  return {
    listEnabledDescriptors(): AuthProviderDescriptor[] {
      return Array.from(map.values()).map((a) => ({
        id: a.id,
        label: a.label,
      }));
    },
    getEnabledOrThrow(providerId: string): AuthProviderAdapter {
      const found = map.get(providerId.trim().toLowerCase());
      if (!found) {
        throw new AppError({
          code: "PROVIDER_NOT_ENABLED",
          message: "Phương thức xác thực này không được bật trong phiên bản hiện tại.",
          status: 404,
        });
      }
      return found;
    },
  };
}

export function getServerAuthProviderRegistry() {
  const env = getServerEnv();
  return createProviderRegistry([googleAuthAdapter], env.authEnabledProviders);
}
