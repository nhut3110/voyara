import { describe, it, expect, vi } from "vitest";
const query = vi.hoisted(() => vi.fn());
vi.mock("@/server/db/private-pg", () => ({
  getPrivatePgPool: () => ({ query }),
}));
import { requireAiAdmission } from "@/server/ai/admission";
describe("Account scoped AI anti-spam", () => {
  it("uses an atomic per-account bucket without storing prompts or credentials", async () => {
    query.mockResolvedValueOnce({ rows: [{ allowed: true }] });
    await requireAiAdmission("fixture-user");
    expect(query).toHaveBeenLastCalledWith(
      "SELECT * FROM private.consume_rate_limit($1,20,60)",
      ["ai_admission:fixture-user"],
    );
  });
  it("blocks denied or missing limiter results", async () => {
    for (const rows of [[{ allowed: false, retry_after_seconds: 42 }], []]) {
      query.mockResolvedValueOnce({ rows });
      await expect(requireAiAdmission("fixture-user")).rejects.toMatchObject({
        code: "AI_REQUEST_RATE_LIMITED",
        status: 429,
      });
    }
  });
});
