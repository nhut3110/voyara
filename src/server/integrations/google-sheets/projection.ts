import sheetsContract from "@contracts/sheets-projection.json";
import { minorToMajorDecimalString, type ExpenseStage, type FxMode } from "@/lib/money";

export interface SheetCellStringValue {
  userEnteredValue: {
    stringValue: string;
  };
}

export interface SheetProjectionExpenseInput {
  expenseId: string;
  expenseVersion: number;
  expenseStage: ExpenseStage;
  paymentDate: string;
  title: string;
  categorySlug: string;
  categoryLabel: string;
  payerKind: "member" | "external";
  payerName: string;
  originalCurrency: string;
  originalScale: number;
  originalAmountMinor: string;
  homeCurrency: string;
  homeScale: number;
  homeAmountMinor: string;
  fxMode: FxMode;
  rateHomePerOriginal: string;
  fxObservedDate: string | null;
  fxProvider: string | null;
  note: string | null;
  hasAttachment: boolean;
  createdAt: string;
  updatedAt: string;
  sourceSequence: string;
}

function cell(value: string | null | undefined): SheetCellStringValue {
  return {
    userEnteredValue: {
      stringValue: value ?? "",
    },
  };
}

export const SHEETS_PROJECTION_HEADERS: readonly string[] =
  sheetsContract.columns.map((c) => c.key);

export function formatExpenseProjectionRow(
  expense: SheetProjectionExpenseInput,
  options: { includeNotes: boolean }
): { cells: SheetCellStringValue[] } {
  const originalMajor = minorToMajorDecimalString(
    expense.originalAmountMinor,
    expense.originalScale
  );
  const homeMajor = minorToMajorDecimalString(
    expense.homeAmountMinor,
    expense.homeScale
  );

  const byKey: Record<string, string> = {
    expense_id: expense.expenseId,
    expense_version: String(expense.expenseVersion),
    expense_stage: expense.expenseStage,
    payment_date: expense.paymentDate,
    title: expense.title,
    category_slug: expense.categorySlug,
    category_label: expense.categoryLabel,
    payer_kind: expense.payerKind,
    payer_name: expense.payerName,
    original_currency: expense.originalCurrency,
    original_amount: originalMajor,
    original_amount_minor: expense.originalAmountMinor,
    home_currency: expense.homeCurrency,
    home_amount: homeMajor,
    home_amount_minor: expense.homeAmountMinor,
    fx_mode: expense.fxMode,
    rate_home_per_original: expense.rateHomePerOriginal,
    fx_observed_date: expense.fxObservedDate ?? "",
    fx_provider: expense.fxProvider ?? "",
    note: options.includeNotes ? (expense.note ?? "") : "",
    has_attachment: expense.hasAttachment ? "true" : "false",
    created_at: expense.createdAt,
    updated_at: expense.updatedAt,
    record_status: "active",
    source_sequence: expense.sourceSequence,
  };

  return {
    cells: SHEETS_PROJECTION_HEADERS.map((key) => cell(byKey[key] ?? "")),
  };
}

export function formatDeletedExpenseSlotRow(params: {
  expenseId: string;
  expenseVersion: number;
  sourceSequence: string;
}): { cells: SheetCellStringValue[] } {
  const byKey: Record<string, string> = {
    expense_id: params.expenseId,
    expense_version: String(params.expenseVersion),
    record_status: "deleted",
    source_sequence: params.sourceSequence,
  };

  return {
    cells: SHEETS_PROJECTION_HEADERS.map((key) => cell(byKey[key] ?? "")),
  };
}
