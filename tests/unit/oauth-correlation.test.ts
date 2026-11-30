import { describe, expect, it, vi } from "vitest";
const { query } = vi.hoisted(() => ({ query: vi.fn(async () => ({ rows: [], rowCount: 1 })) }));
vi.mock("@/server/db/private-pg", () => ({ getPrivatePgPool: () => ({ query }) }));
vi.mock("@/server/env", () => ({ getServerEnv: () => ({
  supabaseUrl: "https://auth.example.test",
  sessionKeyRing: { activeVersion: "fixture", keys: { fixture: Buffer.alloc(32, 7) } },
}) }));
import { googleAuthAdapter } from "@/server/auth/providers/google";
import { sha256Hex } from "@/server/security/crypto";

describe("Exact OAuth callback and cookie correlation", () => {
  it("keeps state out of redirect_to and binds both cookie parts to the persisted one-use context", async () => {
    const result = await googleAuthAdapter.start({ intent: "sign_in", requestOrigin: "https://voyara.example.test", returnPath: "/spaces" });
    const [state = "", nonce = ""] = result.browserNonce.split(".");
    expect(state).toMatch(/^[\w-]{43}$/);
    expect(nonce).toMatch(/^[\w-]{43}$/);
    expect(new URL(result.authorizeUrl).searchParams.get("redirect_to")).toBe("https://voyara.example.test/auth/callback");
    const params = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(params[1][0]).toBe(sha256Hex(state));
    expect(params[1][3]).toBe(sha256Hex(nonce));
  });
});
