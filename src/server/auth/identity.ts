import "server-only";
import { createRemoteJWKSet, decodeJwt, jwtVerify } from "jose";
import { getServerEnv } from "@/server/env";

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
export async function verifyAccessJwt(accessToken: string) {
  const env = getServerEnv();
  jwks ??= createRemoteJWKSet(new URL(`${env.supabaseUrl}/auth/v1/.well-known/jwks.json`));
  await jwtVerify(accessToken, jwks, {
    issuer: `${env.supabaseUrl}/auth/v1`,
    audience: "authenticated",
    algorithms: ["ES256", "RS256"],
    requiredClaims: ["sub", "iat", "exp", "session_id"],
  });
  return extractClaimsFromAccessJwt(accessToken);
}

export interface TrustedAuthIdentity {
  authUserId: string;
  providerId: string;
  providerSubject: string;
  verifiedEmail: string | null;
  displayNameCandidate: string;
  authSessionId: string | null;
  aal: "aal1" | "aal2";
  sessionIssuedAt: Date;
}

export interface AuthTokenPair {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export function extractClaimsFromAccessJwt(accessToken: string): {
  sub: string;
  sessionId: string | null;
  aal: "aal1" | "aal2";
  issuedAtEpochSec: number;
} {
  const payload = decodeJwt(accessToken);
  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new Error("AUTH_TOKEN_MISSING_SUB");
  }
  const sessionId =
    typeof payload.session_id === "string" ? payload.session_id : null;
  const aal = payload.aal === "aal2" ? "aal2" : "aal1";
  const issuedAtEpochSec =
    typeof payload.iat === "number"
      ? payload.iat
      : Math.floor(Date.now() / 1000);
  return {
    sub: payload.sub,
    sessionId,
    aal,
    issuedAtEpochSec,
  };
}

export function normalizeSupabaseAuthUser(
  rawUser: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, unknown>;
    identities?: Array<{
      provider?: string;
      id?: string;
      identity_data?: Record<string, unknown>;
    }>;
  },
  expectedProviderId: string,
  tokenClaims: {
    sessionId: string | null;
    aal: "aal1" | "aal2";
    issuedAtEpochSec: number;
  }
): TrustedAuthIdentity {
  if (!rawUser?.id) {
    throw new Error("AUTH_IDENTITY_MISSING_UUID");
  }
  const matchedIdentity = (rawUser.identities ?? []).find(
    (item) => item.provider === expectedProviderId
  );
  if (!matchedIdentity || !matchedIdentity.id) {
    throw new Error("AUTH_EXPECTED_PROVIDER_MISMATCH");
  }
  const emailVerified = matchedIdentity.identity_data?.email_verified;
  if (emailVerified === false) {
    throw new Error("AUTH_PROVIDER_EMAIL_UNVERIFIED");
  }

  const rawName =
    (typeof rawUser.user_metadata?.full_name === "string"
      ? rawUser.user_metadata.full_name
      : null) ||
    (typeof rawUser.user_metadata?.name === "string"
      ? rawUser.user_metadata.name
      : null) ||
    (typeof matchedIdentity.identity_data?.full_name === "string"
      ? matchedIdentity.identity_data.full_name
      : null) ||
    "Du khách Voyara";

  const sanitizedName = rawName
    .normalize("NFKC")
    .replace(/[<>\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);

  return {
    authUserId: rawUser.id,
    providerId: expectedProviderId,
    providerSubject: String(matchedIdentity.id),
    verifiedEmail: rawUser.email ?? null,
    displayNameCandidate: sanitizedName || "Du khách Voyara",
    authSessionId: tokenClaims.sessionId,
    aal: tokenClaims.aal,
    sessionIssuedAt: new Date(tokenClaims.issuedAtEpochSec * 1000),
  };
}
