import { afterEach, describe, it, expect, vi } from "vitest";
import {
  sealAiCredential,
  openAiCredential,
} from "@/server/ai/credential-envelope";
const ctx = {
  ownerId: "owner-a",
  spaceId: "space-a",
  baseUrl: "https://api.example.com/v1",
  modelId: "model-a",
};
afterEach(() => vi.unstubAllEnvs());
describe("AI credential application envelope", () => {
  it("uses randomized authenticated encryption bound to owner, space, endpoint and model", () => {
    vi.stubEnv("AI_CREDENTIAL_ACTIVE_KEY_VERSION", "v1");
    vi.stubEnv(
      "AI_CREDENTIAL_KEYS_JSON",
      JSON.stringify({ v1: Buffer.alloc(32, 7).toString("base64") }),
    );
    const secret = "fixture-secret-not-for-production";
    const a = sealAiCredential(secret, ctx),
      b = sealAiCredential(secret, ctx);
    expect(a).not.toBe(b);
    expect(a).not.toContain(secret);
    expect(openAiCredential(a, ctx)).toBe(secret);
    for (const patch of [
      { ownerId: "other" },
      { spaceId: "other" },
      { baseUrl: "https://evil.example/v1" },
      { modelId: "other" },
    ])
      expect(() => openAiCredential(a, { ...ctx, ...patch })).toThrow();
    const tampered = JSON.parse(a);
    tampered.ciphertext = Buffer.alloc(50).toString("base64url");
    expect(() => openAiCredential(JSON.stringify(tampered), ctx)).toThrow();
    vi.stubEnv(
      "AI_CREDENTIAL_KEYS_JSON",
      JSON.stringify({ v1: Buffer.alloc(32, 9).toString("base64") }),
    );
    expect(() => openAiCredential(a, ctx)).toThrow();
  });
  it("fails closed without external master key and refuses legacy plaintext", () => {
    vi.stubEnv("AI_CREDENTIAL_KEYS_JSON", "");
    vi.stubEnv("AI_CREDENTIAL_ACTIVE_KEY_VERSION", "");
    expect(() => sealAiCredential("secret", ctx)).toThrow();
    expect(() => openAiCredential("plaintext-key", ctx)).toThrow(
      /REENCRYPTION/,
    );
  });
  it("can decrypt an old version while a new key is active", () => {
    const keys = JSON.stringify({
      v1: Buffer.alloc(32, 1).toString("base64"),
      v2: Buffer.alloc(32, 2).toString("base64"),
    });
    vi.stubEnv("AI_CREDENTIAL_KEYS_JSON", keys);
    vi.stubEnv("AI_CREDENTIAL_ACTIVE_KEY_VERSION", "v1");
    const a = sealAiCredential("secret", ctx);
    vi.stubEnv("AI_CREDENTIAL_ACTIVE_KEY_VERSION", "v2");
    expect(openAiCredential(a, ctx)).toBe("secret");
  });
});
