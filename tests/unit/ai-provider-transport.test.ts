import { beforeEach, describe, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  dns: vi.fn(),
  fetch: vi.fn(),
  close: vi.fn(),
  destroy: vi.fn(),
  lookup: undefined as
    | undefined
    | ((
        h: string,
        o: { all?: boolean },
        cb: (e: unknown, a: unknown, f?: number) => void,
      ) => void),
}));
vi.mock("node:dns/promises", () => ({ lookup: mocks.dns }));
vi.mock("undici", () => ({
  Agent: class {
    constructor(options: { connect: { lookup: typeof mocks.lookup } }) {
      mocks.lookup = options.connect.lookup;
    }
    close = mocks.close;
    destroy = mocks.destroy;
  },
  fetch: mocks.fetch,
}));
import { fetchAiProvider } from "@/server/ai/provider-fetch";
beforeEach(() => {
  vi.clearAllMocks();
});
describe("provider DNS-pinned transport", () => {
  it("rejects mixed public/private answers before sending any credential", async () => {
    mocks.dns.mockResolvedValue([
      { address: "1.1.1.1", family: 4 },
      { address: "169.254.169.254", family: 4 },
    ]);
    await expect(
      fetchAiProvider("https://custom.example/v1/models", {
        headers: { Authorization: "Bearer fixture" },
      }),
    ).rejects.toThrow(/NOT_ALLOWED/);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("pins the validated address into the connection rather than resolving it again", async () => {
    mocks.dns.mockResolvedValue([{ address: "1.1.1.1", family: 4 }]);
    mocks.fetch.mockResolvedValue(new Response('{"data":[]}'));
    const response = await fetchAiProvider("https://custom.example/v1/models");
    await response.text();
    let pinned: unknown;
    mocks.lookup!("custom.example", { all: true }, (_err, addresses) => {
      pinned = addresses;
    });
    expect(pinned).toEqual([{ address: "1.1.1.1", family: 4 }]);
    expect(mocks.dns).toHaveBeenCalledTimes(1);
    expect(mocks.fetch.mock.calls[0]?.[1].redirect).toBe("manual");
  });
  it("refuses redirects instead of forwarding Authorization to a new host", async () => {
    mocks.dns.mockResolvedValue([{ address: "1.1.1.1", family: 4 }]);
    mocks.fetch.mockResolvedValue(
      new Response("", {
        status: 302,
        headers: { location: "http://169.254.169.254/" },
      }),
    );
    await expect(
      fetchAiProvider("https://custom.example/v1/models", {
        headers: { Authorization: "Bearer fixture" },
      }),
    ).rejects.toThrow(/REDIRECT_FORBIDDEN/);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});
