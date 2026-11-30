import { describe, expect, it } from "vitest";
import { realtimeConnectSources } from "@/lib/realtime-origin";

describe("Realtime CSP origins", () => {
  it("allows only the configured HTTPS project and its WSS endpoint", () => {
    expect(realtimeConnectSources("https://project.supabase.co/path")).toEqual(["https://project.supabase.co", "wss://project.supabase.co"]);
  });
  it("rejects non-loopback plaintext and malformed configuration", () => {
    expect(realtimeConnectSources("http://example.com")).toEqual([]);
    expect(realtimeConnectSources("not-a-url")).toEqual([]);
    expect(realtimeConnectSources("http://127.0.0.1:54321")).toEqual(["http://127.0.0.1:54321", "ws://127.0.0.1:54321"]);
  });
});
