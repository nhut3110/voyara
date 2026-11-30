import { afterAll, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

vi.mock("@/server/env", () => ({ getServerEnv: () => ({ supabaseUrl: "https://auth.example.test" }) }));
import { verifyAccessJwt } from "@/server/auth/identity";

describe("Supabase JWT verification", () => {
  afterAll(() => vi.unstubAllGlobals());
  it("verifies the signature, audience, issuer and expiration instead of trusting decoded claims", async () => {
    const keys = await generateKeyPair("ES256");
    const jwk = await exportJWK(keys.publicKey);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ keys: [{ ...jwk, kid: "fixture-key", alg: "ES256", use: "sig" }] }), { headers: { "content-type": "application/json" } })));
    const sign = (key = keys.privateKey, audience = "authenticated", expiry = "5m") => new SignJWT({ session_id: "11111111-1111-4111-8111-111111111111", aal: "aal1" })
      .setProtectedHeader({ alg: "ES256", kid: "fixture-key" }).setSubject("fixture-user")
      .setIssuer("https://auth.example.test/auth/v1").setAudience(audience).setIssuedAt().setExpirationTime(expiry).sign(key);
    expect((await verifyAccessJwt(await sign())).sub).toBe("fixture-user");
    await expect(verifyAccessJwt(await sign((await generateKeyPair("ES256")).privateKey))).rejects.toThrow();
    await expect(verifyAccessJwt(await sign(keys.privateKey, "wrong-audience"))).rejects.toThrow();
    await expect(verifyAccessJwt(await sign(keys.privateKey, "authenticated", "-1s"))).rejects.toThrow();
  });
});
