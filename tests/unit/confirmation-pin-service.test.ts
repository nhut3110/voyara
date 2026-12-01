import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedWebSession } from "@/server/auth/session";
const mocks = vi.hoisted(() => ({ query: vi.fn(), hash: vi.fn(), verify: vi.fn() }));
vi.mock("@/server/db/private-pg", () => ({ getPrivatePgPool: () => ({ query: mocks.query }), withPrivateTransaction: async (fn: (client: { query: typeof mocks.query }) => Promise<unknown>) => fn({ query: mocks.query }) }));
vi.mock("@/server/env", () => ({ getServerEnv: () => ({ mfaRecoveryPepperRing: {} }) }));
vi.mock("@/server/security/pin-crypto", () => ({ isConfirmationPin: (v: unknown) => typeof v === "string" && /^\d{6}$/.test(v), hashConfirmationPin: mocks.hash, verifyConfirmationPin: mocks.verify }));
import { requireConfirmationPin, setConfirmationPin } from "@/server/auth/confirmation-pin";
const session = { userId: "alice", sessionHash: "session" } as AuthenticatedWebSession;
beforeEach(() => { vi.resetAllMocks(); mocks.hash.mockResolvedValue({ hash: "hash", salt: "salt", version: "v1" }); });
describe("PIN server gate", () => {
  it("requires setup before a sensitive action", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [] });
    await expect(requireConfirmationPin(session, null)).rejects.toMatchObject({ code: "PIN_SETUP_REQUIRED" });
  });
  it("does not count opening the dialog as a wrong guess", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ locked: false }] });
    await expect(requireConfirmationPin(session, null)).rejects.toMatchObject({ code: "PIN_REQUIRED" });
    expect(mocks.query).toHaveBeenCalledTimes(1);
  });
  it("locks the fifth failed attempt and persists the increment", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ failed_attempts: 4 }] }).mockResolvedValueOnce({ rows: [{ allowed: true }] }).mockResolvedValueOnce({ rows: [] });
    mocks.verify.mockResolvedValue(false);
    await expect(requireConfirmationPin(session, "999999")).rejects.toMatchObject({ code: "PIN_LOCKED", status: 429 });
    expect(mocks.query.mock.calls[2]?.[0]).toContain("failed_attempts = failed_attempts + 1");
  });
  it("rejects even the correct PIN during lockout without hashing", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ locked: true }] });
    await expect(requireConfirmationPin(session, "123456")).rejects.toMatchObject({ code: "PIN_LOCKED" });
    expect(mocks.verify).not.toHaveBeenCalled();
  });
  it("enforces the daily failed-guess cap even before hashing", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{}] }).mockResolvedValueOnce({ rows: [{ allowed: false }] });
    await expect(requireConfirmationPin(session, "123456")).rejects.toMatchObject({ code: "PIN_RATE_LIMITED" });
    expect(mocks.verify).not.toHaveBeenCalled();
  });
  it("accepts a valid PIN and clears failed attempts", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{}] }).mockResolvedValueOnce({ rows: [{ allowed: true }] }).mockResolvedValueOnce({ rows: [] });
    mocks.verify.mockResolvedValue(true);
    await expect(requireConfirmationPin(session, "123456")).resolves.toBeUndefined();
  });
  it("allows first setup without Google reauth", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rowCount: 0 }).mockResolvedValueOnce({ rows: [] });
    await expect(setConfirmationPin(session, "012345")).resolves.toBeUndefined();
    expect(mocks.query).toHaveBeenCalledTimes(4);
  });
  it("rejects PIN change when fresh Google proof is missing", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rowCount: 0 });
    await expect(setConfirmationPin(session, "012345")).rejects.toMatchObject({ code: "REAUTH_REQUIRED" });
    expect(mocks.hash).not.toHaveBeenCalled();
  });
  it("consumes fresh Google proof when changing a PIN", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rows: [] });
    await expect(setConfirmationPin(session, "012345")).resolves.toBeUndefined();
    expect(mocks.query.mock.calls[2]?.[0]).toContain("reauth_verified_at = NULL");
  });
});
