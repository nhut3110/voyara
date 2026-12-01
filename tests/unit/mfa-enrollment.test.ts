import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("undici", () => ({ Agent: class { async close() {} }, fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args) }));
vi.mock("@/server/env", () => ({ getServerEnv: () => ({ supabaseUrl: "https://auth.example.test", supabasePublishableKey: "public-test" }) }));
vi.mock("@/server/db/private-pg", () => ({ withPrivateTransaction: vi.fn(), getPrivatePgPool: vi.fn() }));
vi.mock("@/server/auth/session", () => ({ createOrRotateWebSession: vi.fn() }));
vi.mock("@/server/auth/identity", () => ({ verifyAccessJwt: vi.fn() }));
import { enrollTotpFactor, getVerifiedTotpFactorId, challengeAndVerifyTotpFactor } from "@/server/auth/mfa";
import type { AuthenticatedWebSession } from "@/server/auth/session";

const session = { userId: "owner", accessToken: "test-access" } as AuthenticatedWebSession;
afterEach(() => vi.unstubAllGlobals());
describe("TOTP enrollment contract", () => {
  it("returns the URI and secret required to render enrollment QR locally", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ id: "factor", totp: { uri: "otpauth://totp/Voyara?secret=TEST", secret: "TEST", qr_code: "svg" } }));
    vi.stubGlobal("fetch", fetcher);
    expect(await enrollTotpFactor(session)).toEqual({ factor_id: "factor", uri: "otpauth://totp/Voyara?secret=TEST", secret: "TEST", qr_code: "svg" });
    expect(fetcher).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer test-access" }) }));
  });
  it("selects only a verified TOTP belonging to the authenticated account", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ id: "owner", factors: [{ id: "pending", factor_type: "totp", status: "unverified" }, { id: "verified", factor_type: "totp", status: "verified" }] })));
    expect(await getVerifiedTotpFactorId(session)).toBe("verified");
  });
  it("rejects a different account returned by the auth service", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ id: "someone-else", factors: [] })));
    await expect(getVerifiedTotpFactorId(session)).rejects.toMatchObject({ code: "MFA_IDENTITY_MISMATCH" });
  });
  it("rejects malformed codes without contacting Auth", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    await expect(challengeAndVerifyTotpFactor({ session, factorId: "factor", code: "12a456" })).rejects.toMatchObject({ code: "MFA_INVALID_CODE" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("does not upgrade a session when Auth rejects the OTP", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ id: "challenge" })).mockResolvedValueOnce(new Response(null, { status: 422 })));
    await expect(challengeAndVerifyTotpFactor({ session, factorId: "factor", code: "123456" })).rejects.toMatchObject({ code: "MFA_INVALID_CODE" });
  });
});
