import { sensitiveVariants } from "./sensitive-values";
import { getCategoryBySlug, getCurrencyByCode } from "@/lib/catalogs";
import {
  parseMajorInputToMinor,
  resolveExpenseConversion,
  type ExpenseStage,
  type FxMode,
} from "@/lib/money";
import type { PayerInputWire } from "@/lib/payer-and-note";

export interface RawAiExpenseProposal {
  title: string;
  category_slug: string;
  expense_date: string;
  foreign_currency: string;
  amount_foreign: string;
  home_paid: string | null;
  manual_rate: string | null;
  payer: PayerInputWire | null;
  note: string | null;
  evidence: string;
  expense_stage: ExpenseStage | null;
}

/**
 * Redacts literal credentials, Bearer tokens, and sk-/nvapi- secret patterns
 * from untrusted provider responses before persistence or UI rendering.
 */
export function sanitizeProviderTextOutput(
  text: string,
  activeSecrets: readonly string[] = []
): string {
  let out = text;
  for (const sec of sensitiveVariants(activeSecrets)) {
    if (sec && sec.length >= 6) {
      out = out.replaceAll(sec, "[REDACTED]");
    }
  }
  out = out.replace(
    /\b(?:Bearer\s+[A-Za-z0-9._~+/=-]{8,}|sk-[A-Za-z0-9_-]{8,}|nvapi-[A-Za-z0-9_-]{8,})\b/gi,
    "[REDACTED]"
  );
  return out.slice(0, 8000);
}

export function normalizeProposalDraftFields(params: {
  spaceHomeCurrency: string;
  proposal: RawAiExpenseProposal;
}) {
  const { proposal, spaceHomeCurrency } = params;
  const missingFields: string[] = [];

  const cat = getCategoryBySlug(proposal.category_slug);
  if (!cat) {
    missingFields.push("category_slug");
  }

  const cur = getCurrencyByCode(proposal.foreign_currency);
  if (!cur || !cur.selectable) {
    missingFields.push("foreign_currency");
  }

  let amountForeignMinor: string | null = null;
  if (cur?.selectable) {
    try {
      amountForeignMinor = parseMajorInputToMinor(
        proposal.amount_foreign,
        cur.code
      );
    } catch {
      missingFields.push("amount_foreign");
    }
  }

  if (proposal.expense_stage === null) {
    missingFields.push("expense_stage");
  }

  const hasHomePaid =
    proposal.home_paid !== null && proposal.home_paid !== "";
  const hasManualRate =
    proposal.manual_rate !== null && proposal.manual_rate !== "";

  let fxMode: FxMode =
    cur?.code === spaceHomeCurrency ? "identity" : "api_quote";
  let homePaidMinor: string | null = null;
  let amountHomeMinorPreview: string | null = null;
  let derivedRatePreview: string | null = null;

  if (hasHomePaid && hasManualRate) {
    missingFields.push("fx_source_conflict");
  } else if (cur?.code === spaceHomeCurrency) {
    fxMode = "identity";
    amountHomeMinorPreview = amountForeignMinor;
    derivedRatePreview = "1";
  } else if (hasHomePaid && amountForeignMinor && cur?.selectable) {
    try {
      homePaidMinor = parseMajorInputToMinor(
        proposal.home_paid!,
        spaceHomeCurrency
      );
      const conv = resolveExpenseConversion({
        foreignCurrency: cur.code,
        homeCurrency: spaceHomeCurrency,
        amountForeignMinor,
        fxInput: { mode: "home_paid", homePaidMinor },
      });
      fxMode = "home_paid";
      amountHomeMinorPreview = conv.amountHomeMinor;
      derivedRatePreview = conv.rateHomePerForeign;
    } catch {
      missingFields.push("home_paid");
    }
  } else if (hasManualRate && amountForeignMinor && cur?.selectable) {
    try {
      const conv = resolveExpenseConversion({
        foreignCurrency: cur.code,
        homeCurrency: spaceHomeCurrency,
        amountForeignMinor,
        fxInput: {
          mode: "manual_rate",
          rateHomePerForeign: proposal.manual_rate!,
        },
      });
      fxMode = "manual_rate";
      amountHomeMinorPreview = conv.amountHomeMinor;
      derivedRatePreview = conv.rateHomePerForeign;
    } catch {
      missingFields.push("manual_rate");
    }
  } else {
    fxMode = "api_quote";
  }

  return {
    title: proposal.title.trim().slice(0, 120),
    categorySlug: cat?.slug ?? "other",
    expenseDate: proposal.expense_date,
    expenseStage: proposal.expense_stage,
    foreignCurrency: cur?.code ?? spaceHomeCurrency,
    amountForeignMajor: proposal.amount_foreign,
    amountForeignMinor,
    fxMode,
    homePaidMinor,
    manualRate: hasManualRate ? proposal.manual_rate : null,
    amountHomeMinorPreview,
    derivedRatePreview,
    payer: proposal.payer,
    note: proposal.note,
    evidence: proposal.evidence.slice(0, 1000),
    missingFields,
  };
}
