import { minorToMajorDecimalString, type ExpenseStage, type FxMode } from "@/lib/money";

export interface CsvExpenseRow {
  id: string;
  expenseStage: ExpenseStage;
  expenseDate: string;
  title: string;
  categorySlug: string;
  payerKind: "member" | "external";
  payerDisplayNameSnapshot: string;
  foreignCurrencyCode: string;
  foreignCurrencyScale: number;
  amountForeignMinor: string;
  homeCurrencyCode: string;
  homeCurrencyScale: number;
  amountHomeMinor: string;
  fxMode: FxMode;
  rateHomePerForeign: string;
  fxObservedDate: string | null;
  fxProvider: string | null;
  note: string | null;
  hasAttachment: boolean;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function escapeCsvTextCell(raw: string | null | undefined): string {
  if (raw === null || raw === undefined || raw === "") {
    return "";
  }
  let safe = String(raw);
  if (FORMULA_PREFIX_RE.test(safe) || /^[\s]*[=+\-@]/.test(safe)) {
    safe = `'${safe}`;
  }
  const escaped = safe.replaceAll('"', '""');
  return `"${escaped}"`;
}

export function escapeCsvTrustedNumericOrToken(raw: string | null | undefined): string {
  if (raw === null || raw === undefined || raw === "") {
    return "";
  }
  const s = String(raw);
  if (!/^[A-Za-z0-9._:-]+$/.test(s)) {
    return escapeCsvTextCell(s);
  }
  return s;
}

export function buildSafeExpensesCsv(
  rows: readonly CsvExpenseRow[],
  options: { includeNotes: boolean; includeBom?: boolean }
): string {
  const headers = [
    "expense_id",
    "expense_stage",
    "payment_date",
    "title",
    "category_slug",
    "payer_kind",
    "payer_display_name",
    "original_currency",
    "original_amount",
    "original_amount_minor",
    "home_currency",
    "home_amount",
    "home_amount_minor",
    "fx_mode",
    "rate_home_per_original",
    "fx_observed_date",
    "fx_provider",
    ...(options.includeNotes ? ["note"] : []),
    "has_attachment",
  ];

  const lines: string[] = [headers.join(",")];

  for (const r of rows) {
    const originalMajor = minorToMajorDecimalString(
      r.amountForeignMinor,
      r.foreignCurrencyScale
    );
    const homeMajor = minorToMajorDecimalString(
      r.amountHomeMinor,
      r.homeCurrencyScale
    );

    const cols = [
      escapeCsvTrustedNumericOrToken(r.id),
      escapeCsvTrustedNumericOrToken(r.expenseStage),
      escapeCsvTrustedNumericOrToken(r.expenseDate),
      escapeCsvTextCell(r.title),
      escapeCsvTrustedNumericOrToken(r.categorySlug),
      escapeCsvTrustedNumericOrToken(r.payerKind),
      escapeCsvTextCell(r.payerDisplayNameSnapshot),
      escapeCsvTrustedNumericOrToken(r.foreignCurrencyCode),
      escapeCsvTrustedNumericOrToken(originalMajor),
      escapeCsvTrustedNumericOrToken(r.amountForeignMinor),
      escapeCsvTrustedNumericOrToken(r.homeCurrencyCode),
      escapeCsvTrustedNumericOrToken(homeMajor),
      escapeCsvTrustedNumericOrToken(r.amountHomeMinor),
      escapeCsvTrustedNumericOrToken(r.fxMode),
      escapeCsvTrustedNumericOrToken(r.rateHomePerForeign),
      escapeCsvTrustedNumericOrToken(r.fxObservedDate),
      escapeCsvTrustedNumericOrToken(r.fxProvider),
      ...(options.includeNotes ? [escapeCsvTextCell(r.note)] : []),
      r.hasAttachment ? "true" : "false",
    ];
    lines.push(cols.join(","));
  }

  const body = lines.join("\r\n") + "\r\n";
  return options.includeBom !== false ? `\uFEFF${body}` : body;
}
