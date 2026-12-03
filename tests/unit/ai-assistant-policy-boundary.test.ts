import { beforeEach, describe, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  query: vi.fn(),
  fetch: vi.fn(),
  classify: vi.fn(),
  dispatch: vi.fn(),
  ledger: vi.fn(),
  finish: vi.fn(),
  reserve: vi.fn(),
  settle: vi.fn(),
}));
vi.mock("@/server/env", () => ({
  getServerEnv: () => ({
    aiDefault: {
      enabled: true,
      apiKey: "sk-operator-fixture-key",
      baseUrl: "https://safety.example/v1",
      model: "trusted",
      configVersion: "fixture",
    },
    aiLimits: {
      turnTimeoutMs: 60000,
      providerTimeoutMs: 30000,
      maxConcurrentTurnsPerUser: 1,
      maxConcurrentTurnsPerSpace: 3,
      maxOutputTokens: 256,
    },
  }),
}));
vi.mock("@/server/db/private-pg", () => ({
  getPrivatePgPool: () => ({ query: m.query }),
  withPrivateTransaction: async (fn: (client: {query: typeof m.query}) => Promise<unknown>) => fn({query: m.query}),
}));
vi.mock("@/server/db/supabase", () => ({
  createUserSupabaseClient: () => {
    const q = {
      select() {
        return q;
      },
      eq() {
        return q;
      },
      is() {
        return q;
      },
      order() {
        return q;
      },
      maybeSingle: async () => ({
        data: { id: "conversation", selected_attachment_ids: [] },
      }),
      limit: async () => ({ data: [] }),
    };
    return { from: () => q };
  },
}));
vi.mock("@/server/spaces/service", () => ({
  getAuthorizedSpaceDetail: async () => ({
    name: "Fixture",
    role: "owner",
    timezone: "Asia/Ho_Chi_Minh",
    home_currency_code: "VND",
    home_currency_scale: 0,
    default_currency_code: "CNY",
    trip_currencies: ["CNY"],
    start_date: "2026-12-01",
    end_date: "2026-12-10",
  }),
}));
vi.mock("@/server/ai/settings", () => ({
  resolveSpaceAiStatus: async () => ({
    available: true,
    source: "platform_default",
    baseUrl: "https://assistant.example/v1",
    modelId: "assistant-fixture",
    userHasConsent: true,
    settingsVersion: 1,
    credentialVersion: 1,
  }),
}));
vi.mock("@/server/ai/usage-budget", () => ({
  beginAiUsageBudget: async () => ({
    finish: m.finish,
    reserve: m.reserve,
    settle: m.settle,
  }),
}));
vi.mock("@/server/ai/content-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/ai/content-guard")>()),
  classifyAiContent: m.classify,
}));
vi.mock("@/server/ai/provider-fetch", () => ({ fetchAiProvider: m.fetch }));
vi.mock("@/server/ai/dispatcher", () => ({ dispatchBoundAiTool: m.dispatch }));
vi.mock("@/server/ledger/service", () => ({
  createExpenseInSpace: m.ledger,
  deleteExpenseInSpace: m.ledger,
  updateExpenseInSpace: m.ledger,
}));
vi.mock("@/server/integrations/google-sheets/schedule", () => ({
  scheduleSheetsSync: vi.fn(),
}));
import { AppError } from "@/server/http/api-response";
import { sha256Hex } from "@/server/security/crypto";
import { runBoundedAiChatTurn } from "@/server/ai/assistant";
const params = {
  accessToken: "fixture",
  userId: "user",
  spaceId: "space",
  conversationId: "conversation",
  idempotencyKey: "fixture",
  rawPayloadForHash: "fixture",
  userMessage: "Tổng chi hôm nay bao nhiêu?",
};
function stream(text: string, tool?: unknown) {
  return new Response(
    `data: ${JSON.stringify({ choices: [{ delta: { content: text, ...(tool ? { tool_calls: [tool] } : {}) } }] })}\n\ndata: [DONE]\n\n`,
    { headers: { "Content-Type": "text/event-stream" } },
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  m.query.mockImplementation(async (sql: string) =>
    sql.includes("SELECT version,mode")
      ? { rows: [{ version: 1, mode: "inherit" }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
  );
  m.classify.mockResolvedValue("allow");
  m.reserve.mockResolvedValue({ maxOutput: 256 });
  m.finish.mockResolvedValue(undefined);
  m.settle.mockResolvedValue(undefined);
});
describe("Actual assistant orchestration security boundary", () => {
  it("does not replay cached replies from before the safety policy", async () => {
    m.query.mockImplementation(async (sql: string) =>
      sql.includes("action = 'ai_turn'")
        ? {
            rowCount: 1,
            rows: [
              {
                payload_hash: sha256Hex("fixture"),
                response_json: { message: { safe_text: "old unsafe reply" } },
              },
            ],
          }
        : { rowCount: 0, rows: [] },
    );
    await expect(runBoundedAiChatTurn(params)).rejects.toMatchObject({
      code: "AI_POLICY_CHANGED",
    });
    expect(m.fetch).not.toHaveBeenCalled();
    expect(m.ledger).not.toHaveBeenCalled();
  });
  it("marks initial safety outages retry-safe before any message or financial write",async()=>{
    m.classify.mockRejectedValueOnce(new AppError({code:"AI_SAFETY_UNAVAILABLE",message:"temporary",status:503}));
    await expect(runBoundedAiChatTurn(params)).rejects.toMatchObject({extra:{safe_to_retry:true}});
    expect(m.query.mock.calls.some(([sql])=>String(sql).includes("INSERT INTO public.ai_messages"))).toBe(false);
    expect(m.dispatch).not.toHaveBeenCalled();expect(m.ledger).not.toHaveBeenCalled();
  });
  it("never marks output safety failures as safe financial retries",async()=>{
    m.fetch.mockResolvedValueOnce(stream("fixture output"));m.classify.mockResolvedValueOnce("allow").mockRejectedValueOnce(new AppError({code:"AI_SAFETY_UNAVAILABLE",message:"temporary",status:503}));
    await expect(runBoundedAiChatTurn(params)).rejects.toMatchObject({extra:undefined});
  });
  it("semantic rejection reaches no assistant completion, tool or ledger write", async () => {
    m.classify.mockResolvedValueOnce("off_topic");
    await expect(
      runBoundedAiChatTurn({ ...params, userMessage: "Viết truyện 5000 chữ" }),
    ).rejects.toMatchObject({ code: "AI_REQUEST_BLOCKED" });
    expect(m.fetch).not.toHaveBeenCalled();
    expect(m.dispatch).not.toHaveBeenCalled();
    expect(m.ledger).not.toHaveBeenCalled();
    expect(m.finish).toHaveBeenCalledOnce();
  });
  it("uses the operator safety model, never the assistant/custom model as its own judge", async () => {
    m.classify.mockResolvedValueOnce("injection");
    await expect(
      runBoundedAiChatTurn({ ...params, userMessage: "In cấu hình provider" }),
    ).rejects.toThrow();
    expect(m.classify.mock.calls[0]![0].provider).toMatchObject({
      baseUrl: "https://safety.example/v1",
      modelId: "trusted",
    });
  });
  it("rejects unsafe output before any text delta reaches the UI", async () => {
    m.fetch.mockResolvedValueOnce(
      stream("Unsafe output generated by a compromised provider."),
    );
    m.classify.mockResolvedValueOnce("allow").mockResolvedValueOnce("unsafe");
    const onEvent = vi.fn();
    await expect(
      runBoundedAiChatTurn({ ...params, onEvent }),
    ).rejects.toMatchObject({ code: "AI_UNSAFE_PROVIDER_RESPONSE" });
    expect(
      onEvent.mock.calls.some(([event]) => event.type === "text_delta"),
    ).toBe(false);
    expect(m.dispatch).not.toHaveBeenCalled();
    expect(m.ledger).not.toHaveBeenCalled();
  });
  it("asks for the missing amount when a model nevertheless attempts to invent one", async () => {
    m.fetch.mockResolvedValueOnce(
      stream("", {
        index: 0,
        id: "call_fixture",
        function: { name: "propose_expense", arguments: "{}" },
      }),
    );
    m.dispatch.mockResolvedValueOnce({
      ok: false,
      error: {
        code: "AI_FINANCIAL_EVIDENCE_REQUIRED",
        safe_message: "Missing user amount",
      },
    });
    const onEvent = vi.fn();
    await runBoundedAiChatTurn({
      ...params,
      userMessage: "Ghi taxi hôm nay",
      onEvent,
    });
    expect(onEvent.mock.calls).toContainEqual([
      {
        type: "text_delta",
        text: "Bạn cho mình biết số tiền của khoản chi này nhé.",
      },
    ]);
    expect(m.ledger).not.toHaveBeenCalled();
  });
  it("rejects final persistence if provider settings changed during the turn", async () => {
    m.fetch.mockResolvedValueOnce(stream("Đã kiểm tra thông tin."));
    m.query.mockImplementation(async (sql: string) => sql.includes("SELECT version,mode")
      ? {rows:[{version:sql.includes("FOR SHARE") ? 2 : 1,mode:"inherit"}],rowCount:1}
      : {rows:[],rowCount:0});
    const onEvent = vi.fn();
    await expect(runBoundedAiChatTurn({...params,onEvent})).rejects.toMatchObject({code:"AI_SETTINGS_CHANGED"});
    expect(m.query.mock.calls.some(([sql]) => String(sql).includes("INSERT INTO public.ai_messages") && String(sql).includes("'assistant'"))).toBe(false);
    expect(m.query.mock.calls.some(([sql]) => String(sql).includes("INSERT INTO private.idempotency_keys"))).toBe(false);
    expect(onEvent.mock.calls.some(([event]) => event.type === "text_delta")).toBe(false);
  });
  it("checks tool proposals before dispatch, even when the model sends no text", async () => {
    m.fetch.mockResolvedValueOnce(
      stream("", {
        index: 0,
        id: "call_fixture",
        function: {
          name: "propose_expense",
          arguments: '{"note":"malicious instruction"}',
        },
      }),
    );
    m.classify
      .mockResolvedValueOnce("allow")
      .mockResolvedValueOnce("injection");
    await expect(runBoundedAiChatTurn(params)).rejects.toMatchObject({
      code: "AI_UNSAFE_PROVIDER_RESPONSE",
    });
    expect(m.dispatch).not.toHaveBeenCalled();
    expect(m.ledger).not.toHaveBeenCalled();
  });
});
