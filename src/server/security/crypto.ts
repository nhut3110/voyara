import "server-only";
import crypto from "node:crypto";

export interface KeyRing {
  activeVersion: string;
  keys: Record<string, Buffer>;
}

export interface SealedValue {
  ciphertext: string;
  keyVersion: string;
}

export function generateRandomBase64UrlToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

export function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

export function constantTimeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Authenticated AES-256-GCM encryption bound to an explicit context AAD.
 * Ciphertext format: base64url(iv[12] || tag[16] || encryptedBytes)
 */
export function encryptWithKeyRing(
  ring: KeyRing,
  plaintext: string,
  aadContext: string
): SealedValue {
  const key = ring.keys[ring.activeVersion];
  if (!key || key.byteLength !== 32) {
    throw new Error(`Active encryption key '${ring.activeVersion}' is invalid`);
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aadContext, "utf8"));
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  const payload = Buffer.concat([iv, tag, encrypted]).toString("base64url");
  return {
    ciphertext: payload,
    keyVersion: ring.activeVersion,
  };
}

export function decryptWithKeyRing(
  ring: KeyRing,
  ciphertext: string,
  keyVersion: string,
  aadContext: string
): string {
  const key = ring.keys[keyVersion];
  if (!key || key.byteLength !== 32) {
    throw new Error(`Unknown encryption key version '${keyVersion}'`);
  }
  const raw = Buffer.from(ciphertext, "base64url");
  if (raw.byteLength < 28) {
    throw new Error("Malformed ciphertext");
  }
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const body = raw.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(aadContext, "utf8"));
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(body), decipher.final()]);
  return decrypted.toString("utf8");
}

const BASE32_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Generates 10 one-time MFA recovery codes, each with 160 bits of CSPRNG entropy.
 */
export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(20); // 160 bits
    let chars = "";
    for (let j = 0; j < 32; j++) {
      const byteIdx = Math.floor((j * 5) / 8);
      const bitOffset = (j * 5) % 8;
      const b0 = bytes[byteIdx] ?? 0;
      const b1 = bytes[byteIdx + 1] ?? 0;
      const val = ((b0 << 8) | b1) >> (11 - bitOffset);
      chars += BASE32_ALPHABET[val & 31];
    }
    codes.push(
      `${chars.slice(0, 8)}-${chars.slice(8, 16)}-${chars.slice(16, 24)}-${chars.slice(24, 32)}`
    );
  }
  return codes;
}

export function normalizeRecoveryCode(raw: string): string {
  return raw
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function hashRecoveryCode(
  pepperRing: KeyRing,
  rawCode: string,
  userId: string
): { codeHash: string; pepperVersion: string } {
  const pepper = pepperRing.keys[pepperRing.activeVersion];
  if (!pepper || pepper.byteLength !== 32) {
    throw new Error("Invalid active MFA recovery pepper");
  }
  const normalized = normalizeRecoveryCode(rawCode);
  if (normalized.length < 12) {
    throw new Error("INVALID_RECOVERY_CODE");
  }
  const hmac = crypto
    .createHmac("sha256", pepper)
    .update(`${userId}:${normalized}`, "utf8")
    .digest("hex");
  return {
    codeHash: hmac,
    pepperVersion: pepperRing.activeVersion,
  };
}

export function verifyRecoveryCode(
  pepperRing: KeyRing,
  rawCode: string,
  userId: string,
  expectedHash: string,
  pepperVersion: string
): boolean {
  const pepper = pepperRing.keys[pepperVersion];
  if (!pepper || pepper.byteLength !== 32) {
    return false;
  }
  const normalized = normalizeRecoveryCode(rawCode);
  if (normalized.length < 12) {
    return false;
  }
  const computed = crypto
    .createHmac("sha256", pepper)
    .update(`${userId}:${normalized}`, "utf8")
    .digest("hex");
  return constantTimeEqualStrings(computed, expectedHash);
}

export interface CursorPayload {
  spaceId: string;
  filterHash: string;
  lastExpenseDate: string;
  lastId: string;
}

export function signOpaqueCursor(
  signingKey: Buffer,
  payload: CursorPayload
): string {
  if (signingKey.byteLength !== 32) {
    throw new Error("Cursor signing key must be 32 bytes");
  }
  const encodedBody = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", signingKey)
    .update(encodedBody, "utf8")
    .digest("base64url");
  return `${encodedBody}.${sig}`;
}

export function verifyOpaqueCursor(
  signingKey: Buffer,
  token: string,
  expectedSpaceId: string,
  expectedFilterHash: string
): CursorPayload {
  if (signingKey.byteLength !== 32) {
    throw new Error("Cursor signing key must be 32 bytes");
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error("INVALID_CURSOR");
  }
  const expectedSig = crypto
    .createHmac("sha256", signingKey)
    .update(parts[0], "utf8")
    .digest("base64url");
  if (!constantTimeEqualStrings(parts[1], expectedSig)) {
    throw new Error("INVALID_CURSOR_SIGNATURE");
  }
  const parsed = JSON.parse(
    Buffer.from(parts[0], "base64url").toString("utf8")
  ) as CursorPayload;
  if (
    parsed.spaceId !== expectedSpaceId ||
    parsed.filterHash !== expectedFilterHash ||
    typeof parsed.lastExpenseDate !== "string" ||
    typeof parsed.lastId !== "string"
  ) {
    throw new Error("CURSOR_SCOPE_MISMATCH");
  }
  return parsed;
}
