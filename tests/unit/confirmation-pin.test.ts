import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hashConfirmationPin, isConfirmationPin, verifyConfirmationPin } from "@/server/security/pin-crypto";
import { requiresConfirmationPin } from "@/server/security/confirmation-policy";

const ring = { activeVersion: "v2", keys: { v1: randomBytes(32), v2: randomBytes(32) } };
describe("account confirmation PIN", () => {
  it("accepts exactly six ASCII digits including leading zeroes", () => {
    for (const valid of ["000001", "123456", "000000"]) expect(isConfirmationPin(valid)).toBe(true);
    for (const invalid of [123456, "12345", "1234567", "１２３４５６", "123 456", null, "12345a"]) expect(isConfirmationPin(invalid)).toBe(false);
  });
  it("uses unique salted hashes bound to the account and external pepper", async () => {
    const first = await hashConfirmationPin("012345", "alice", ring);
    const second = await hashConfirmationPin("012345", "alice", ring);
    expect(first.hash).not.toBe(second.hash);
    const stored = { pin_hash: first.hash, salt: first.salt, pepper_version: first.version };
    expect(await verifyConfirmationPin("012345", "alice", ring, stored)).toBe(true);
    expect(await verifyConfirmationPin("012345", "bob", ring, stored)).toBe(false);
    expect(await verifyConfirmationPin("654321", "alice", ring, stored)).toBe(false);
    expect(await verifyConfirmationPin("012345", "alice", { activeVersion: "v2", keys: { v2: randomBytes(32) } }, stored)).toBe(false);
  });
  it("can verify an old pepper version during key rotation", async () => {
    const first = await hashConfirmationPin("123456", "alice", ring, undefined, "v1");
    expect(await verifyConfirmationPin("123456", "alice", ring, { pin_hash: first.hash, salt: first.salt, pepper_version: "v1" })).toBe(true);
  });
  it.each([
    ["DELETE", "/api/v1/account"], ["DELETE", "/api/v1/spaces/a"],
    ["PUT", "/api/v1/spaces/a/ai/settings"], ["POST", "/api/v1/spaces/a/ai/providers"],
    ["POST", "/api/v1/spaces/a/integrations/google-sheets/authorize"],
    ["POST", "/api/v1/spaces/a/ownership-transfers"], ["DELETE", "/api/v1/spaces/a/members/b"],
    ["POST", "/api/v1/auth/mfa/unenroll"], ["POST", "/api/v1/auth/mfa/recovery-codes"],
    ["DELETE", "/api/v1/spaces/a/expenses/b"], ["DELETE", "/api/v1/%61ccount/"],
  ])("requires a PIN for %s %s", (method, path) => expect(requiresConfirmationPin(method, path)).toBe(true));
  it.each([
    ["GET", "/api/v1/account"], ["GET", "/api/v1/spaces/a/ai/settings"],
    ["POST", "/api/v1/spaces/a/expenses"], ["POST", "/api/v1/spaces/a/expenses/batch"],
    ["POST", "/api/v1/auth/sign-out"], ["POST", "/api/v1/auth/reauth"], ["PUT", "/api/v1/account/pin"],
    ["POST", "/api/v1/auth/mfa/challenge"], ["PUT", "/api/v1/auth/mfa/recovery-codes"],
  ])("keeps ordinary/recovery flow accessible for %s %s", (method, path) => expect(requiresConfirmationPin(method, path)).toBe(false));
});
