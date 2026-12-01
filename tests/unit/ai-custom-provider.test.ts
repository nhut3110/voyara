import { afterEach, describe, it, expect, vi } from "vitest";
import { validateCustomProviderBaseUrl } from "@/server/ai/provider-url";
import { isPublicProviderAddress } from "@/server/ai/provider-fetch";
afterEach(() => vi.unstubAllEnvs());
describe("custom AI endpoint boundary", () => {
  it("permits public HTTPS shapes while rejecting unsafe URL forms", () => {
    expect(
      validateCustomProviderBaseUrl("https://custom.example/v1", [])
        .canonicalBaseUrl,
    ).toBe("https://custom.example/v1");
    for (const url of [
      "http://example.com/v1",
      "https://127.0.0.1/v1",
      "https://2130706433/v1",
      "https://[::1]/v1",
      "https://metadata.google.internal/v1",
      "https://example.com/%2e%2e/admin",
      "https://example.com/v1?x=1",
      "https://user:key@example.com/v1",
    ])
      expect(() => validateCustomProviderBaseUrl(url, [])).toThrow();
  });
  it("rejects private, metadata, mapped loopback, link-local and reserved DNS answers", () => {
    for (const address of [
      "127.0.0.1",
      "10.0.0.2",
      "172.16.1.1",
      "192.168.1.1",
      "169.254.169.254",
      "0.0.0.0",
      "::1",
      "::ffff:127.0.0.1",
      "fc00::1",
      "fe80::1",
      "192.0.2.2",
    ])
      expect(isPublicProviderAddress(address), address).toBe(false);
    expect(isPublicProviderAddress("1.1.1.1")).toBe(true);
    expect(isPublicProviderAddress("2606:4700:4700::1111")).toBe(true);
  });
  it("never allows the development exception in production or for a different origin/port", () => {
    vi.stubEnv("AI_DEV_PROVIDER_BASE_URL", "http://localhost:20128/v1");
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("NODE_ENV", "production");
    expect(() =>
      validateCustomProviderBaseUrl("http://localhost:20128/v1", []),
    ).toThrow();
    vi.stubEnv("NODE_ENV", "development");
    expect(
      validateCustomProviderBaseUrl("http://localhost:20128/v1", [])
        .providerRegistryId,
    ).toBe("local-development");
    expect(() =>
      validateCustomProviderBaseUrl("http://localhost:20129/v1", []),
    ).toThrow();
    vi.stubEnv("APP_ENV", "production");
    expect(() =>
      validateCustomProviderBaseUrl("http://localhost:20128/v1", []),
    ).toThrow();
  });
});
