import Decimal from "decimal.js";
import { getSelectableCurrencyOrThrow } from "@/lib/catalogs";

// Docs 03: >= 50 significant digits internal precision, HALF_UP rounding
Decimal.set({
  precision: 64,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -40,
  toExpPos: 40,
});

export const MAX_MINOR_AMOUNT = new Decimal("1000000000000000"); // 10^15
export const MAX_FX_RATE = new Decimal("1000000000000"); // 10^12

export type FxMode = "home_paid" | "manual_rate" | "api_quote" | "identity";
export type ExpenseStage = "preparation" | "during_trip" | "after_trip";

export type FxInputPayload =
  | { mode: "identity" }
  | { mode: "home_paid"; homePaidMinor: string }
  | { mode: "manual_rate"; rateHomePerForeign: string }
  | { mode: "api_quote"; quoteId: string; acceptStale?: boolean };

export interface QuoteGrantContext {
  quoteId: string;
  spaceId: string;
  baseCode: string;
  quoteCode: string;
  requestedDate: string;
  observedDate: string;
  rate: string;
  provider: string;
  expiresAt: Date;
  observedLagHours: number;
  staleAcceptanceRequired?: boolean;
}

export interface ResolvedConversion {
  foreignCurrency: string;
  foreignScale: number;
  homeCurrency: string;
  homeScale: number;
  amountForeignMinor: string;
  amountHomeMinor: string;
  fxMode: FxMode;
  rateHomePerForeign: string;
  fxObservedDate: string | null;
  fxProvider: string | null;
}

function assertCanonicalMinorString(raw: string, label: string): Decimal {
  if (typeof raw !== "string" || !/^-?\d+$/.test(raw.trim())) {
    throw new Error(`AMOUNT_INVALID: ${label}`);
  }
  const d = new Decimal(raw.trim());
  if (!d.isInteger() || d.lte(0) || d.gt(MAX_MINOR_AMOUNT)) {
    throw new Error(`AMOUNT_OUT_OF_RANGE: ${label}`);
  }
  return d;
}

export function validateRateString(raw: string): Decimal {
  if (
    typeof raw !== "string" ||
    !/^-?\d+(?:\.\d+)?$/.test(raw.trim())
  ) {
    throw new Error("RATE_INVALID");
  }
  const trimmed = raw.trim();
  const [, frac = ""] = trimmed.split(".");
  if (frac.length > 12) {
    throw new Error("RATE_PRECISION_EXCEEDED");
  }
  const d = new Decimal(trimmed);
  if (!d.isFinite() || d.lte(0) || d.gt(MAX_FX_RATE)) {
    throw new Error("RATE_OUT_OF_RANGE");
  }
  return d;
}

/**
 * Parses major-unit user input (canonical dot decimal OR unambiguous vi-VN comma decimal)
 * into integer minor-unit string. Rejects scientific notation, negative/zero, precision overflow,
 * and ambiguous grouping when `strictAmbiguity` is enabled.
 */
export function parseMajorInputToMinor(
  rawInput: string,
  currencyCode: string,
  options?: { strictAmbiguity?: boolean; locale?: "vi-VN" | "canonical" }
): string {
  const currency = getSelectableCurrencyOrThrow(currencyCode);
  const scale = currency.minor_units;
  const cleaned = rawInput.normalize("NFKC").trim().replace(/\s+/g, "");
  if (!cleaned) {
    throw new Error("AMOUNT_REQUIRED");
  }
  if (/[eE]/.test(cleaned)) {
    throw new Error("AMOUNT_SCIENTIFIC_FORBIDDEN");
  }
  if (cleaned.startsWith("-") || cleaned.startsWith("+")) {
    throw new Error("AMOUNT_OUT_OF_RANGE");
  }

  let canonical = cleaned;
  const hasDot = cleaned.includes(".");
  const hasComma = cleaned.includes(",");

  if (hasDot && hasComma) {
    // vi-VN: 3.040.000,50 -> dots are thousands, last comma is decimal
    const lastDot = cleaned.lastIndexOf(".");
    const lastComma = cleaned.lastIndexOf(",");
    if (lastComma > lastDot && /^\d{1,3}(?:\.\d{3})+,\d+$/.test(cleaned)) {
      canonical = cleaned.replaceAll(".", "").replace(",", ".");
    } else if (lastDot > lastComma && /^\d{1,3}(?:,\d{3})+\.\d+$/.test(cleaned)) {
      if (options?.strictAmbiguity) {
        throw new Error("AMOUNT_AMBIGUOUS");
      }
      canonical = cleaned.replaceAll(",", "");
    } else {
      throw new Error("AMOUNT_AMBIGUOUS");
    }
  } else if (hasComma) {
    const parts = cleaned.split(",");
    if (parts.length > 2) {
      throw new Error("AMOUNT_AMBIGUOUS");
    }
    canonical = `${parts[0]}.${parts[1]}`;
  } else if (hasDot) {
    const parts = cleaned.split(".");
    if (parts.length > 2) {
      // Multiple dots in vi-VN e.g. 3.040.000 -> thousands separator when scale=0 or exact 3-digit groups
      if (/^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
        if (options?.strictAmbiguity && scale > 0) {
          throw new Error("AMOUNT_AMBIGUOUS");
        }
        canonical = cleaned.replaceAll(".", "");
      } else {
        throw new Error("AMOUNT_AMBIGUOUS");
      }
    } else if (
      options?.strictAmbiguity &&
      scale > 0 &&
      /^\d{1,3}\.\d{3}$/.test(cleaned)
    ) {
      // Single dot followed by 3 digits in a 2-decimal currency like CNY ("3.500") is ambiguous!
      throw new Error("AMOUNT_AMBIGUOUS");
    } else if (scale === 0 && /^\d{1,3}\.\d{3}$/.test(cleaned) && options?.locale === "vi-VN") {
      canonical = cleaned.replaceAll(".", "");
    }
  }

  if (!/^\d+(?:\.\d+)?$/.test(canonical)) {
    throw new Error("AMOUNT_INVALID");
  }

  const [, frac = ""] = canonical.split(".");
  if (frac.length > scale) {
    throw new Error("AMOUNT_PRECISION");
  }

  const major = new Decimal(canonical);
  const minor = major.mul(new Decimal(10).pow(scale));
  if (!minor.isInteger()) {
    throw new Error("AMOUNT_PRECISION");
  }
  if (minor.lte(0) || minor.gt(MAX_MINOR_AMOUNT)) {
    throw new Error("AMOUNT_OUT_OF_RANGE");
  }
  return minor.toFixed(0);
}

export function minorToMajorDecimalString(
  minorStr: string,
  scale: number
): string {
  const minor = new Decimal(minorStr);
  const major = minor.div(new Decimal(10).pow(scale));
  return major.toFixed(scale);
}

export function formatMinorAmount(
  minorStr: string,
  currencyCode: string,
  locale = "vi-VN"
): string {
  const currency = getSelectableCurrencyOrThrow(currencyCode);
  const scale = currency.minor_units;
  const minor = new Decimal(minorStr);
  const isNeg = minor.isNeg();
  const absMinor = minor.abs();
  const divisor = new Decimal(10).pow(scale);
  const intPart = absMinor.divToInt(divisor).toFixed(0);
  const fracPart =
    scale > 0
      ? absMinor.mod(divisor).toFixed(0).padStart(scale, "0")
      : "";

  const groupSep = locale === "vi-VN" ? "." : ",";
  const decSep = locale === "vi-VN" ? "," : ".";
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, groupSep);
  const formattedNum =
    scale > 0 ? `${groupedInt}${decSep}${fracPart}` : groupedInt;
  return `${isNeg ? "-" : ""}${formattedNum} ${currency.code}`;
}

export function formatDisplayRate(
  rateStr: string,
  maxDecimals = 6,
  locale = "vi-VN"
): string {
  const d = new Decimal(rateStr);
  const rounded = d.toDecimalPlaces(maxDecimals, Decimal.ROUND_HALF_UP);
  const str = rounded.toFixed();
  const [intPart = "0", fracPart] = str.split(".");
  const groupSep = locale === "vi-VN" ? "." : ",";
  const decSep = locale === "vi-VN" ? "," : ".";
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, groupSep);
  return fracPart ? `${groupedInt}${decSep}${fracPart}` : groupedInt;
}

/** Preserve integer zeros whether numeric came from SQL text or PostgREST JSON. */
export function canonicalRateString(value: string): string {
  const rate = new Decimal(value);
  if (!rate.isFinite() || !rate.isPositive()) throw new Error("INVALID_RATE");
  return rate.toFixed();
}

function normalizeStoredRate(d: Decimal): string {
  // Store up to 18 decimal places matching numeric(38,18), trimmed of trailing zeros
  const fixed18 = d.toDecimalPlaces(18, Decimal.ROUND_HALF_UP).toFixed(18);
  return fixed18.replace(/\.?0+$/, "");
}

export function resolveExpenseConversion(params: {
  foreignCurrency: string;
  homeCurrency: string;
  amountForeignMinor: string;
  fxInput: FxInputPayload;
  quoteGrant?: QuoteGrantContext;
  expectedSpaceId?: string;
  expenseDate?: string;
  now?: Date;
}): ResolvedConversion {
  const foreignEntry = getSelectableCurrencyOrThrow(params.foreignCurrency);
  const homeEntry = getSelectableCurrencyOrThrow(params.homeCurrency);
  const fMinor = assertCanonicalMinorString(
    params.amountForeignMinor,
    "amount_foreign_minor"
  );

  const rawFx = params.fxInput as Record<string, unknown>;
  if (!rawFx || typeof rawFx.mode !== "string") {
    throw new Error("FX_INPUT_CONFLICT");
  }

  // Reject conflicting manual sources sent simultaneously
  const hasHomePaid =
    rawFx.homePaidMinor !== undefined && rawFx.homePaidMinor !== null;
  const hasManualRate =
    rawFx.rateHomePerForeign !== undefined && rawFx.rateHomePerForeign !== null;
  const hasQuoteId = rawFx.quoteId !== undefined && rawFx.quoteId !== null;

  if (
    (hasHomePaid && hasManualRate) ||
    (hasHomePaid && hasQuoteId) ||
    (hasManualRate && hasQuoteId)
  ) {
    throw new Error("FX_INPUT_CONFLICT");
  }

  const fMajor = fMinor.div(new Decimal(10).pow(foreignEntry.minor_units));
  const homeScaleFactor = new Decimal(10).pow(homeEntry.minor_units);

  if (foreignEntry.code === homeEntry.code) {
    if (params.fxInput.mode !== "identity" || hasHomePaid || hasManualRate || hasQuoteId) {
      throw new Error("FX_INPUT_CONFLICT");
    }
    return {
      foreignCurrency: foreignEntry.code,
      foreignScale: foreignEntry.minor_units,
      homeCurrency: homeEntry.code,
      homeScale: homeEntry.minor_units,
      amountForeignMinor: fMinor.toFixed(0),
      amountHomeMinor: fMinor.toFixed(0),
      fxMode: "identity",
      rateHomePerForeign: "1",
      fxObservedDate: null,
      fxProvider: null,
    };
  }

  if (params.fxInput.mode === "identity") {
    throw new Error("FX_INPUT_CONFLICT");
  }

  if (params.fxInput.mode === "home_paid") {
    if (!hasHomePaid) {
      throw new Error("FX_INPUT_CONFLICT");
    }
    const hMinor = assertCanonicalMinorString(
      params.fxInput.homePaidMinor,
      "home_paid_minor"
    );
    const hMajor = hMinor.div(homeScaleFactor);
    const derivedRate = hMajor.div(fMajor);
    if (derivedRate.lte(0) || derivedRate.gt(MAX_FX_RATE)) {
      throw new Error("RATE_OUT_OF_RANGE");
    }
    return {
      foreignCurrency: foreignEntry.code,
      foreignScale: foreignEntry.minor_units,
      homeCurrency: homeEntry.code,
      homeScale: homeEntry.minor_units,
      amountForeignMinor: fMinor.toFixed(0),
      amountHomeMinor: hMinor.toFixed(0),
      fxMode: "home_paid",
      rateHomePerForeign: normalizeStoredRate(derivedRate),
      fxObservedDate: null,
      fxProvider: null,
    };
  }

  if (params.fxInput.mode === "manual_rate") {
    if (!hasManualRate) {
      throw new Error("FX_INPUT_CONFLICT");
    }
    const rate = validateRateString(params.fxInput.rateHomePerForeign);
    // Multiply once in major units, then HALF_UP round to home minor units
    const hMajorExact = fMajor.mul(rate);
    const hMinorRounded = hMajorExact
      .mul(homeScaleFactor)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    if (hMinorRounded.lte(0) || hMinorRounded.gt(MAX_MINOR_AMOUNT)) {
      throw new Error("AMOUNT_OUT_OF_RANGE");
    }
    return {
      foreignCurrency: foreignEntry.code,
      foreignScale: foreignEntry.minor_units,
      homeCurrency: homeEntry.code,
      homeScale: homeEntry.minor_units,
      amountForeignMinor: fMinor.toFixed(0),
      amountHomeMinor: hMinorRounded.toFixed(0),
      fxMode: "manual_rate",
      rateHomePerForeign: normalizeStoredRate(rate),
      fxObservedDate: null,
      fxProvider: null,
    };
  }

  if (params.fxInput.mode === "api_quote") {
    if (!hasQuoteId || !params.quoteGrant) {
      throw new Error("FX_QUOTE_REQUIRED");
    }
    const grant = params.quoteGrant;
    const now = params.now ?? new Date();
    if (grant.quoteId !== params.fxInput.quoteId) {
      throw new Error("FX_QUOTE_INVALID");
    }
    if (params.expectedSpaceId && grant.spaceId !== params.expectedSpaceId) {
      throw new Error("FX_QUOTE_SPACE_MISMATCH");
    }
    if (
      grant.baseCode !== foreignEntry.code ||
      grant.quoteCode !== homeEntry.code
    ) {
      throw new Error("FX_QUOTE_PAIR_MISMATCH");
    }
    if (params.expenseDate && grant.requestedDate !== params.expenseDate) {
      throw new Error("FX_QUOTE_DATE_MISMATCH");
    }
    if (grant.expiresAt.getTime() <= now.getTime()) {
      throw new Error("FX_QUOTE_EXPIRED");
    }
    if (grant.observedLagHours > 7 * 24) {
      throw new Error("FX_MANUAL_REQUIRED");
    }
    const needsStaleConfirm =
      Boolean(grant.staleAcceptanceRequired) || grant.observedLagHours > 72;
    if (needsStaleConfirm && !params.fxInput.acceptStale) {
      throw new Error("FX_STALE_CONFIRMATION_REQUIRED");
    }

    const rate = new Decimal(grant.rate);
    if (!rate.isFinite() || rate.lte(0) || rate.gt(MAX_FX_RATE)) {
      throw new Error("RATE_OUT_OF_RANGE");
    }
    const hMinorRounded = fMajor
      .mul(rate)
      .mul(homeScaleFactor)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    if (hMinorRounded.lte(0) || hMinorRounded.gt(MAX_MINOR_AMOUNT)) {
      throw new Error("AMOUNT_OUT_OF_RANGE");
    }
    return {
      foreignCurrency: foreignEntry.code,
      foreignScale: foreignEntry.minor_units,
      homeCurrency: homeEntry.code,
      homeScale: homeEntry.minor_units,
      amountForeignMinor: fMinor.toFixed(0),
      amountHomeMinor: hMinorRounded.toFixed(0),
      fxMode: "api_quote",
      rateHomePerForeign: normalizeStoredRate(rate),
      fxObservedDate: grant.observedDate,
      fxProvider: grant.provider,
    };
  }

  throw new Error("FX_INPUT_CONFLICT");
}

export function recalculateOnEdit(params: {
  existing: {
    foreignCurrency: string;
    homeCurrency: string;
    amountForeignMinor: string;
    amountHomeMinor: string;
    fxMode: FxMode;
    rateHomePerForeign: string;
    expenseDate: string;
    expenseStage: ExpenseStage;
  };
  patch: {
    title?: string;
    categorySlug?: string;
    note?: string | null;
    expenseStage?: ExpenseStage;
    expenseDate?: string;
    amountForeignMinor?: string;
    fxInput?: FxInputPayload;
  };
  quoteGrant?: QuoteGrantContext;
  expectedSpaceId?: string;
}): {
  amountForeignMinor: string;
  amountHomeMinor: string;
  fxMode: FxMode;
  rateHomePerForeign: string;
} {
  const { existing, patch } = params;
  const moneyTouched =
    patch.amountForeignMinor !== undefined || patch.fxInput !== undefined;
  const dateChanged =
    patch.expenseDate !== undefined && patch.expenseDate !== existing.expenseDate;

  if (!moneyTouched && (!dateChanged || existing.fxMode !== "api_quote")) {
    return {
      amountForeignMinor: existing.amountForeignMinor,
      amountHomeMinor: existing.amountHomeMinor,
      fxMode: existing.fxMode,
      rateHomePerForeign: existing.rateHomePerForeign,
    };
  }

  if (dateChanged && existing.fxMode === "api_quote" && !patch.fxInput) {
    throw new Error("FX_QUOTE_REQUIRED_FOR_NEW_DATE");
  }

  const nextForeignMinor =
    patch.amountForeignMinor ?? existing.amountForeignMinor;
  const effectiveFxInput: FxInputPayload =
    patch.fxInput ??
    (existing.fxMode === "home_paid"
      ? { mode: "home_paid", homePaidMinor: existing.amountHomeMinor }
      : existing.fxMode === "manual_rate"
        ? { mode: "manual_rate", rateHomePerForeign: existing.rateHomePerForeign }
        : existing.fxMode === "identity"
          ? { mode: "identity" }
          : (() => {
              throw new Error("FX_QUOTE_REQUIRED");
            })());

  const resolved = resolveExpenseConversion({
    foreignCurrency: existing.foreignCurrency,
    homeCurrency: existing.homeCurrency,
    amountForeignMinor: nextForeignMinor,
    fxInput: effectiveFxInput,
    quoteGrant: params.quoteGrant,
    expectedSpaceId: params.expectedSpaceId,
    expenseDate: patch.expenseDate ?? existing.expenseDate,
  });

  return {
    amountForeignMinor: resolved.amountForeignMinor,
    amountHomeMinor: resolved.amountHomeMinor,
    fxMode: resolved.fxMode,
    rateHomePerForeign: resolved.rateHomePerForeign,
  };
}
