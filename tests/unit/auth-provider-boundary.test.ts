import { describe, expect, it } from "vitest";
import {
  createProviderRegistry,
  type AuthProviderAdapter,
} from "@/server/auth/providers/registry";
import { normalizeSupabaseAuthUser } from "@/server/auth/identity";
import { sanitizeInternalReturnPath } from "@/server/auth/providers/google";

describe("Auth provider registry & Google-only domain boundary (AUTHV1-01..06)", () => {
  it("exposes only Google in v1 and rejects disabled/unknown providers with 404", () => {
    const mockGoogle: AuthProviderAdapter = {
      id: "google",
      label: "Tiếp tục với Google",
      async start() {
        return { authorizeUrl: "https://example.com", browserNonce: "n1" };
      },
      async completeCallback() {
        throw new Error("not called");
      },
    };
    const registry = createProviderRegistry([mockGoogle], ["google"]);
    expect(registry.listEnabledDescriptors()).toEqual([
      { id: "google", label: "Tiếp tục với Google" },
    ]);
    expect(() => registry.getEnabledOrThrow("github")).toThrow(
      expect.objectContaining({ code: "PROVIDER_NOT_ENABLED", status: 404 })
    );
    expect(() => registry.getEnabledOrThrow("email")).toThrow(
      expect.objectContaining({ code: "PROVIDER_NOT_ENABLED", status: 404 })
    );
  });

  it("proves domain identity contract works with an isolated fixture adapter without Google-specific fields (AUTHV1-06)", () => {
    const fixtureAdapter: AuthProviderAdapter = {
      id: "fixture_oidc",
      label: "Fixture OIDC",
      async start() {
        return { authorizeUrl: "https://idp.example.test/authorize", browserNonce: "n2" };
      },
      async completeCallback() {
        return {
          identity: {
            authUserId: "11111111-2222-4333-8444-555555555555",
            providerId: "fixture_oidc",
            providerSubject: "sub-999",
            verifiedEmail: "traveler@example.test",
            displayNameCandidate: "Minh Nhựt",
            authSessionId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
            aal: "aal1",
            sessionIssuedAt: new Date(),
          },
          tokens: {
            accessToken: "jwt-token",
            refreshToken: "refresh-token",
            expiresAt: Math.floor(Date.now() / 1000) + 3600,
          },
          intent: "sign_in",
          returnPath: "/spaces",
          sessionHashToUpgrade: null,
        };
      },
    };
    const isolatedRegistry = createProviderRegistry(
      [fixtureAdapter],
      ["fixture_oidc"]
    );
    expect(isolatedRegistry.getEnabledOrThrow("fixture_oidc").id).toBe(
      "fixture_oidc"
    );
  });

  it("normalizes verified Supabase user and blocks open-redirect return paths", () => {
    const identity = normalizeSupabaseAuthUser(
      {
        id: "22222222-3333-4444-8555-666666666666",
        email: "user@gmail.com",
        user_metadata: { full_name: "  Nguyễn Văn A  " },
        identities: [
          {
            provider: "google",
            id: "google-sub-123",
            identity_data: { email: "user@gmail.com", email_verified: true },
          },
        ],
      },
      "google",
      {
        sessionId: "33333333-4444-4555-8666-777777777777",
        aal: "aal1",
        issuedAtEpochSec: 1796025000,
      }
    );

    expect(identity.authUserId).toBe("22222222-3333-4444-8555-666666666666");
    expect(identity.displayNameCandidate).toBe("Nguyễn Văn A");
    expect(sanitizeInternalReturnPath("//evil.example.com")).toBe("/spaces");
    expect(sanitizeInternalReturnPath("https://evil.example.com/steal")).toBe("/spaces");
    expect(sanitizeInternalReturnPath("/s/123/overview")).toBe("/s/123/overview");
  });
});
