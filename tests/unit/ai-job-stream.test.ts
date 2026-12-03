import { beforeEach, describe, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  broadcast: undefined as undefined | ((v: { payload: unknown }) => void),
  status: undefined as undefined | ((v: string) => void),
  remove: vi.fn(),
}));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    realtime: { setAuth: async () => {} },
    removeAllChannels: mocks.remove,
    channel: () => ({
      on(
        _name: string,
        _filter: unknown,
        cb: (v: { payload: unknown }) => void,
      ) {
        mocks.broadcast = cb;
        return this;
      },
      subscribe(cb: (v: string) => void) {
        mocks.status = cb;
        return this;
      },
    }),
  }),
}));
import {
  followAiJobAsResponse,
  consumeAiEvents,
  type AssistantStreamEvent,
} from "@/lib/ai-job-stream";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.broadcast = undefined;
  mocks.status = undefined;
});
describe("durable AI WebSocket delivery", () => {
  it("repairs a missing event, ignores duplicates, and never polls or re-enqueues", async () => {
    let reads = 0;
    mocks.api.mockImplementation(async (path: string) =>
      path.endsWith("/realtime")
        ? {
            url: "https://fixture.supabase.co",
            publishable_key: "public",
            access_token: "fixture-token",
            user_id: "actor",
          }
        : {
            status: "running",
            next_sequence: ++reads === 1 ? 0 : 2,
            events:
              reads === 1
                ? []
                : [
                    {
                      sequence: 1,
                      event: { type: "text_delta", text: "Hello " },
                    },
                    {
                      sequence: 2,
                      event: { type: "text_delta", text: "world" },
                    },
                  ],
          },
    );
    const seen: AssistantStreamEvent[] = [];
    const done = consumeAiEvents(followAiJobAsResponse("space", "job"), (e) =>
      seen.push(e),
    );
    await vi.waitFor(() => expect(mocks.broadcast).toBeTypeOf("function"));
    await vi.waitFor(() => expect(reads).toBe(1));
    mocks.broadcast!({
      payload: {
        job_id: "other-job",
        sequence: 1,
        event: { type: "text_delta", text: "private" },
      },
    });
    mocks.broadcast!({
      payload: {
        job_id: "job",
        sequence: 2,
        event: { type: "text_delta", text: "world" },
      },
    });
    await vi.waitFor(() => expect(reads).toBe(2));
    mocks.broadcast!({
      payload: {
        job_id: "job",
        sequence: 2,
        event: { type: "text_delta", text: "world" },
      },
    });
    mocks.broadcast!({
      payload: { job_id: "job", sequence: 3, event: { type: "done" } },
    });
    await done;
    expect(
      seen
        .filter((e) => e.type === "text_delta")
        .map((e) => e.text)
        .join(""),
    ).toBe("Hello world");
    expect(mocks.remove).toHaveBeenCalled();
    expect(
      mocks.api.mock.calls.every(
        ([path]) =>
          String(path).includes("/realtime") ||
          String(path).includes("/ai/jobs/"),
      ),
    ).toBe(true);
  });
  it("replays a terminal result on reconnect without sending the user request again", async () => {
    let reads = 0;
    mocks.api.mockImplementation(async (path: string) =>
      path.endsWith("/realtime")
        ? {
            url: "https://fixture.supabase.co",
            publishable_key: "public",
            access_token: "fixture",
            user_id: "actor",
          }
        : {
            status: "running",
            next_sequence: ++reads === 1 ? 0 : 1,
            events:
              reads === 1 ? [] : [{ sequence: 1, event: { type: "done" } }],
          },
    );
    const done = consumeAiEvents(
      followAiJobAsResponse("space", "job"),
      () => {},
    );
    await vi.waitFor(() => expect(reads).toBe(1));
    mocks.status!("CHANNEL_ERROR");
    mocks.status!("SUBSCRIBED");
    await done;
    expect(reads).toBe(2);
  });
  it("closes an interrupted job whose replay was scrubbed instead of waiting forever", async () => {
    mocks.api.mockImplementation(async (path: string) => path.endsWith("/realtime")
      ? {url:"https://fixture.supabase.co",publishable_key:"public",access_token:"fixture",user_id:"actor"}
      : {status:"interrupted",next_sequence:0,events:[]});
    const events: AssistantStreamEvent[] = [];
    await expect(consumeAiEvents(followAiJobAsResponse("space", "job"), e => events.push(e))).rejects.toThrow("Lượt AI đã kết thúc");
    expect(events.some(e => e.type === "error" && e.code === "AI_REPLAY_CLEARED")).toBe(true);
    expect(mocks.remove).toHaveBeenCalled();
  });

});
