import { beforeEach, describe, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({ query: vi.fn(), space: vi.fn() }));
vi.mock("@/server/db/private-pg", () => ({
  getPrivatePgPool: () => ({ query: m.query }),
}));
vi.mock("@/server/spaces/service", () => ({
  getAuthorizedSpaceDetail: m.space,
}));
import { dispatchBoundAiTool } from "@/server/ai/dispatcher";
const proposal = {
  title: "Taxi",
  category_slug: "transport",
  expense_date: "2026-12-02",
  foreign_currency: "CNY",
  amount_foreign: "50",
  home_paid: null,
  manual_rate: null,
  payer: null,
  note: null,
  evidence: "Ghi taxi hôm nay",
  expense_stage: "during_trip",
};
beforeEach(() => {
  vi.clearAllMocks();
  m.space.mockResolvedValue({
    role: "owner",
    status: "active",
    timezone: "Asia/Shanghai",
    home_currency_code: "VND",
    home_currency_scale: 0,
  });
});
describe("No ungrounded private draft writes", () => {
  it("blocks guessed amount before a draft is inserted", async () => {
    const result = await dispatchBoundAiTool(
      {
        accessToken: "fixture",
        userId: "user",
        spaceId: "space",
        conversationId: "conversation",
        createdDraftIds: [],
        selectedAttachmentIds: [],
        userMessage: "Ghi taxi hôm nay",
      },
      "propose_expense",
      proposal,
    );
    expect(result).toMatchObject({
      ok: false,
      error: { code: "AI_FINANCIAL_EVIDENCE_REQUIRED" },
    });
    expect(m.query).not.toHaveBeenCalled();
  });
  it("validates every batch item before creating even the first draft", async () => {
    const result = await dispatchBoundAiTool(
      {
        accessToken: "fixture",
        userId: "user",
        spaceId: "space",
        conversationId: "conversation",
        createdDraftIds: [],
        selectedAttachmentIds: [],
        userMessage: "Taxi 50 CNY và cafe 30 CNY",
      },
      "propose_expense_batch",
      {
        items: [
          { ...proposal, evidence: "Taxi 50 CNY" },
          {
            ...proposal,
            title: "Cafe",
            amount_foreign: "900",
            evidence: "cafe 30 CNY",
          },
        ],
      },
    );
    expect(result).toMatchObject({
      ok: false,
      error: { code: "AI_FINANCIAL_EVIDENCE_REQUIRED" },
    });
    expect(m.query).not.toHaveBeenCalled();
  });
});
