import { beforeEach, describe, it, expect, vi } from "vitest";
const mock = vi.hoisted(() => ({
  query: vi.fn(),
  session: vi.fn(),
  pin: vi.fn(),
  ban: vi.fn(),
}));
vi.mock("@/server/db/private-pg", () => ({
  getPrivatePgPool: () => ({ query: mock.query }),
}));
vi.mock("@/server/auth/session", () => ({
  requireAuthenticatedSession: mock.session,
}));
vi.mock("@/server/auth/confirmation-pin", () => ({
  requireConfirmationPin: mock.pin,
}));
vi.mock("@/server/admin/moderation", () => ({ setUserBan: mock.ban }));
import { matchesSuperAdmin, SUPER_ADMIN } from "@/server/admin/identity";
import { requireAdmin } from "@/server/admin/access";
import { POST as unlock } from "@/app/api/v1/admin/unlock/route";
import { POST as ban } from "@/app/api/v1/admin/users/[userId]/ban/route";
import { NextRequest } from "next/server";
const identity = {
  id: SUPER_ADMIN.userId,
  email: SUPER_ADMIN.email,
  provider_id: SUPER_ADMIN.googleSubject,
  verified: true,
};
const session = { userId: SUPER_ADMIN.userId, sessionHash: "server-session" };
function request(path: string, body: unknown) {
  return new NextRequest("https://voyara.example/api/v1/admin/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": "csrf" },
    body: JSON.stringify(body),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  mock.session.mockResolvedValue(session);
  mock.query.mockResolvedValue({ rows: [identity], rowCount: 1 });
  mock.pin.mockResolvedValue(undefined);
});
describe("Fixed super admin boundary", () => {
  it("requires the exact UUID, verified email AND Google subject", () => {
    expect(matchesSuperAdmin(identity)).toBe(true);
    for (const change of [
      { id: "other" },
      { email: "attacker@example.com" },
      { provider_id: "other" },
      { verified: false },
    ])
      expect(matchesSuperAdmin({ ...identity, ...change })).toBe(false);
  });
  it("rejects a regular user before querying metrics or creating a grant", async () => {
    mock.query.mockResolvedValueOnce({
      rows: [{ ...identity, id: "other" }],
      rowCount: 1,
    });
    await expect(
      requireAdmin(request("unlock", { pin: "123456" }), {
        locked: true,
        csrf: true,
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(mock.pin).not.toHaveBeenCalled();
  });
  it("does not trust a client unlock flag", async () => {
    mock.query
      .mockResolvedValueOnce({ rows: [identity], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    await expect(
      requireAdmin(request("", { unlocked: true })),
    ).rejects.toMatchObject({ code: "ADMIN_PIN_REQUIRED" });
  });
  it("checks CSRF before identity and grants", async () => {
    mock.session.mockRejectedValueOnce(new Error("CSRF_INVALID"));
    expect((await unlock(request("unlock", { pin: "123456" }))).status).toBe(
      403,
    );
    expect(mock.query).not.toHaveBeenCalled();
  });
  it("never unlocks after an incorrect PIN", async () => {
    mock.pin.mockRejectedValueOnce(new Error("PIN_INVALID"));
    await unlock(request("unlock", { pin: "000000" }));
    expect(
      mock.query.mock.calls.some(([sql]) =>
        String(sql).includes("SET admin_unlocked_until"),
      ),
    ).toBe(false);
  });
  it("fails closed when PIN changes between verification and grant", async () => {
    mock.query
      .mockResolvedValueOnce({ rows: [identity], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ updated_at: new Date() }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    expect((await unlock(request("unlock", { pin: "123456" }))).status).toBe(
      403,
    );
  });
  it("ban requires fresh PIN even after dashboard unlock", async () => {
    mock.pin.mockRejectedValueOnce(new Error("PIN_REQUIRED"));
    await ban(
      request("users/x/ban", { banned: true, reason: "Test moderation" }),
      {
        params: Promise.resolve({
          userId: "22222222-2222-4222-8222-222222222222",
        }),
      },
    );
    expect(mock.ban).not.toHaveBeenCalled();
  });
  it("rejects unknown moderation fields and oversize reasons", async () => {
    for (const body of [
      { banned: true, reason: "x".repeat(201) },
      { banned: true, reason: "test", role: "super_admin" },
    ]) {
      expect(
        (
          await ban(request("users/x/ban", body), {
            params: Promise.resolve({
              userId: "22222222-2222-4222-8222-222222222222",
            }),
          })
        ).status,
      ).toBe(422);
    }
    expect(mock.ban).not.toHaveBeenCalled();
  });
});
