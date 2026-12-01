import "server-only";
import crypto from "node:crypto";
import {
  encryptWithKeyRing,
  decryptWithKeyRing,
  type KeyRing,
} from "@/server/security/crypto";
import { AppError } from "@/server/http/api-response";
export type CredentialContext = {
  ownerId: string;
  spaceId: string;
  baseUrl: string;
  modelId: string;
};
function rootRing(): KeyRing {
  const activeVersion = process.env.AI_CREDENTIAL_ACTIVE_KEY_VERSION?.trim();
  let raw: Record<string, string>;
  try {
    raw = JSON.parse(process.env.AI_CREDENTIAL_KEYS_JSON ?? "{}");
  } catch {
    throw new Error("AI_CREDENTIAL_KEYS_INVALID");
  }
  if (!activeVersion || !raw[activeVersion])
    throw new AppError({
      code: "AI_ENCRYPTION_NOT_CONFIGURED",
      message: "Chưa cấu hình khóa mã hóa AI phía server.",
      status: 503,
    });
  const keys = Object.fromEntries(
    Object.entries(raw).map(([version, key]) => {
      const bytes = Buffer.from(key, "base64");
      if (bytes.length !== 32) throw new Error("AI_CREDENTIAL_KEYS_INVALID");
      return [version, bytes];
    }),
  );
  return { activeVersion, keys };
}
const aad = (context: CredentialContext) =>
  JSON.stringify([
    "voyara-ai-key-v1",
    context.ownerId,
    context.spaceId,
    context.baseUrl,
    context.modelId,
  ]);
function derive(
  ring: KeyRing,
  salt: string,
  context: CredentialContext,
): KeyRing {
  return {
    activeVersion: ring.activeVersion,
    keys: Object.fromEntries(
      Object.entries(ring.keys).map(([v, key]) => [
        v,
        Buffer.from(
          crypto.hkdfSync(
            "sha256",
            key,
            Buffer.from(salt, "base64url"),
            Buffer.from(aad(context)),
            32,
          ),
        ),
      ]),
    ),
  };
}
export function sealAiCredential(secret: string, context: CredentialContext) {
  const ring = rootRing();
  const salt = crypto.randomBytes(32).toString("base64url");
  return JSON.stringify({
    format: "voyara-ai-v1",
    salt,
    ...encryptWithKeyRing(derive(ring, salt, context), secret, aad(context)),
  });
}
export function openAiCredential(envelope: string, context: CredentialContext) {
  let value: {
    format: string;
    salt: string;
    ciphertext: string;
    keyVersion: string;
  };
  try {
    value = JSON.parse(envelope);
  } catch {
    throw new Error("AI_CREDENTIAL_REENCRYPTION_REQUIRED");
  }
  if (
    value.format !== "voyara-ai-v1" ||
    typeof value.salt !== "string" ||
    Buffer.from(value.salt, "base64url").length !== 32
  )
    throw new Error("AI_CREDENTIAL_INVALID_ENVELOPE");
  return decryptWithKeyRing(
    derive(rootRing(), value.salt, context),
    value.ciphertext,
    value.keyVersion,
    aad(context),
  );
}

export function fingerprintAiCredential(secret: string) {
  const ring = rootRing();
  return crypto
    .createHmac("sha256", ring.keys[ring.activeVersion]!)
    .update("voyara-ai-proof-v1:")
    .update(secret)
    .digest("hex");
}
