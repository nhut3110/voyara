import crypto from "node:crypto";

export interface PayerInputWire {
  kind: "member" | "external";
  member_user_id: string | null;
  name: string | null;
}

export interface ValidatedPayer {
  payerKind: "member" | "external";
  payerUserId: string | null;
  payerName: string | null;
  payerNameNormalized: string | null;
  payerDisplayNameSnapshot: string;
  payerKey: string;
}

export function countUnicodeCodePoints(input: string): number {
  return Array.from(input).length;
}

/**
 * Docs 17: Normalize external payer name with Unicode NFKC + whitespace collapse + case-fold,
 * WITHOUT stripping Vietnamese diacritics. Reject control chars / newlines.
 */
export function normalizeExternalPayerName(rawName: string): {
  display: string;
  normalized: string;
} {
  if (/[\u0000-\u001F\u007F]/.test(rawName)) {
    throw new Error("PAYER_INVALID_NAME");
  }
  const display = rawName.normalize("NFKC").replace(/\s+/g, " ").trim();
  const cpCount = countUnicodeCodePoints(display);
  if (cpCount < 1 || cpCount > 80) {
    throw new Error("PAYER_INVALID_NAME");
  }
  const normalized = display.toLocaleLowerCase("vi-VN");
  return { display, normalized };
}

export function buildPayerKey(params: {
  spaceId: string;
  payerKind: "member" | "external";
  payerUserId: string | null;
  payerNameNormalized: string | null;
}): string {
  if (params.payerKind === "member") {
    if (!params.payerUserId) {
      throw new Error("PAYER_INPUT_CONFLICT");
    }
    return `member:${params.payerUserId}`;
  }
  if (!params.payerNameNormalized) {
    throw new Error("PAYER_INPUT_CONFLICT");
  }
  const hash = crypto
    .createHash("sha256")
    .update(`${params.spaceId.length}:${params.spaceId}:${params.payerNameNormalized}`, "utf8")
    .digest("hex");
  return `external:${hash}`;
}

export function validatePayerInput(params: {
  payer: PayerInputWire | null | undefined;
  actorUserId: string;
  activeMemberNamesById: Map<string, string>;
  spaceId?: string;
}): ValidatedPayer {
  const spaceId = params.spaceId ?? "00000000-0000-0000-0000-000000000000";

  if (params.payer === null || params.payer === undefined) {
    const actorName =
      params.activeMemberNamesById.get(params.actorUserId) ?? "Bạn";
    return {
      payerKind: "member",
      payerUserId: params.actorUserId,
      payerName: null,
      payerNameNormalized: null,
      payerDisplayNameSnapshot: actorName,
      payerKey: buildPayerKey({
        spaceId,
        payerKind: "member",
        payerUserId: params.actorUserId,
        payerNameNormalized: null,
      }),
    };
  }

  const rawObj = params.payer as unknown as Record<string, unknown>;
  const allowedKeys = new Set(["kind", "member_user_id", "name"]);
  for (const k of Object.keys(rawObj)) {
    if (!allowedKeys.has(k)) {
      throw new Error("PAYER_INPUT_CONFLICT");
    }
  }

  if (params.payer.kind === "member") {
    if (
      !params.payer.member_user_id ||
      typeof params.payer.member_user_id !== "string" ||
      params.payer.name !== null
    ) {
      throw new Error("PAYER_INPUT_CONFLICT");
    }
    const memberName = params.activeMemberNamesById.get(
      params.payer.member_user_id
    );
    if (!memberName) {
      throw new Error("PAYER_INVALID_MEMBER");
    }
    return {
      payerKind: "member",
      payerUserId: params.payer.member_user_id,
      payerName: null,
      payerNameNormalized: null,
      payerDisplayNameSnapshot: memberName,
      payerKey: buildPayerKey({
        spaceId,
        payerKind: "member",
        payerUserId: params.payer.member_user_id,
        payerNameNormalized: null,
      }),
    };
  }

  if (params.payer.kind === "external") {
    if (
      params.payer.member_user_id !== null ||
      typeof params.payer.name !== "string"
    ) {
      throw new Error("PAYER_INPUT_CONFLICT");
    }
    const { display, normalized } = normalizeExternalPayerName(
      params.payer.name
    );
    return {
      payerKind: "external",
      payerUserId: null,
      payerName: display,
      payerNameNormalized: normalized,
      payerDisplayNameSnapshot: display,
      payerKey: buildPayerKey({
        spaceId,
        payerKind: "external",
        payerUserId: null,
        payerNameNormalized: normalized,
      }),
    };
  }

  throw new Error("PAYER_INPUT_CONFLICT");
}

export function normalizeExpenseNote(
  rawNote: string | null | undefined
): string | null {
  if (rawNote === null || rawNote === undefined) {
    return null;
  }
  const normalized = rawNote.normalize("NFKC").replace(/\r\n/g, "\n");
  if (normalized.trim().length === 0) {
    return null;
  }
  if (countUnicodeCodePoints(normalized) > 2000) {
    throw new Error("NOTE_TOO_LONG");
  }
  // Reject NUL or non-whitespace C0 control characters
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(normalized)) {
    throw new Error("NOTE_INVALID_CONTROL_CHARS");
  }
  return normalized.trim();
}
