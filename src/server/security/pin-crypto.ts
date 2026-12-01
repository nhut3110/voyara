import "server-only";
import { createHmac, scrypt, timingSafeEqual, randomBytes } from "node:crypto";
import { promisify } from "node:util";
import type { KeyRing } from "@/server/security/crypto";

const derive = promisify(scrypt);
export const isConfirmationPin = (value: unknown): value is string => typeof value === "string" && /^[0-9]{6}$/.test(value);

export async function hashConfirmationPin(pin: string, userId: string, ring: KeyRing, salt = randomBytes(16).toString("hex"), version = ring.activeVersion) {
  if (!isConfirmationPin(pin)) throw new Error("PIN_FORMAT_INVALID");
  const root = ring.keys[version];
  if (!root) throw new Error("PIN_PEPPER_UNAVAILABLE");
  // Domain-separated derived pepper: the MFA recovery root never leaves the web server.
  const pepper = createHmac("sha256", root).update("voyara:confirmation-pin:pepper:v1").digest();
  const input = createHmac("sha256", pepper).update(JSON.stringify([userId, pin])).digest();
  const hash = await (derive as (password: Buffer, salt: string, length: number, options: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>)(input, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return { hash: hash.toString("hex"), salt, version };
}

export async function verifyConfirmationPin(pin: string, userId: string, ring: KeyRing, stored: { pin_hash: string; salt: string; pepper_version: string }) {
  if (!isConfirmationPin(pin)) return false;
  const candidate = await hashConfirmationPin(pin, userId, ring, stored.salt, stored.pepper_version);
  const expected = Buffer.from(stored.pin_hash, "hex");
  return expected.length === 32 && timingSafeEqual(Buffer.from(candidate.hash, "hex"), expected);
}
