import { z } from "zod";
import { getCategoryBySlug, getCurrencyByCode } from "@/lib/catalogs";
import { parseMajorInputToMinor } from "@/lib/money";

export const MAX_EXPENSE_BATCH = 25;
export const IMPORT_COLUMNS = [
  "title",
  "amount",
  "currency",
  "category",
  "date",
  "stage",
  "home_paid",
  "rate",
  "payer_name",
  "note",
] as const;
export const batchRowSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    amount: z.string().trim().min(1).max(40),
    currency: z
      .string()
      .trim()
      .length(3)
      .transform((x) => x.toUpperCase()),
    category: z.string().trim().min(1).max(80),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    stage: z.enum(["preparation", "during_trip", "after_trip"]),
    home_paid: z.string().trim().max(40).optional().default(""),
    rate: z.string().trim().max(40).optional().default(""),
    payer_name: z.string().trim().max(120).optional().default(""),
    payer: z
      .object({
        kind: z.enum(["member", "external"]),
        member_user_id: z.string().nullable(),
        name: z.string().nullable(),
      })
      .strict()
      .nullable()
      .optional(),
    note: z.string().max(2000).optional().default(""),
    acknowledge_stage_mismatch: z.boolean().optional().default(false),
    accept_stale: z.boolean().optional().default(false),
  })
  .strict();
export type BatchExpenseRow = z.infer<typeof batchRowSchema>;
export function decimalMinor(value: string, currency: string) {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(normalized))
    throw new Error(
      "Use a positive amount without thousands separators / Nhập số dương, không dùng dấu phân cách hàng nghìn.",
    );
  return parseMajorInputToMinor(normalized, currency, {
    locale: "canonical",
    strictAmbiguity: false,
  });
}
export function validateBatchRow(row: BatchExpenseRow, homeCurrency: string) {
  if (!getCategoryBySlug(row.category))
    throw new Error("Unknown category / Danh mục không hợp lệ.");
  if (!getCurrencyByCode(row.currency)?.selectable)
    throw new Error("Unknown currency / Tiền tệ không hợp lệ.");
  if (row.home_paid && row.rate)
    throw new Error(
      "Enter home paid OR rate / Chỉ nhập tiền ở nhà hoặc tỷ giá.",
    );
  if (row.payer && row.payer_name)
    throw new Error("Choose one payer / Chỉ chọn một người chi.");
  const date = new Date(`${row.date}T12:00:00Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== row.date
  )
    throw new Error("Invalid date / Ngày không hợp lệ.");
  const amountMinor = decimalMinor(row.amount, row.currency);
  if (row.home_paid) decimalMinor(row.home_paid, homeCurrency);
  if (
    row.rate &&
    (!/^\d+(?:[.,]\d+)?$/.test(row.rate) ||
      !Number.isFinite(Number(row.rate.replace(",", "."))) ||
      Number(row.rate.replace(",", ".")) <= 0)
  )
    throw new Error("Invalid rate / Tỷ giá không hợp lệ.");
  return amountMinor;
}
export function stageForDate(date: string, start: string, end: string) {
  return date < start
    ? ("preparation" as const)
    : date > end
      ? ("after_trip" as const)
      : ("during_trip" as const);
}

/** Exact, versioned column contract; never execute spreadsheet formulas. */
export function rowsFromGrid(
  grid: unknown[][],
  defaults: { currency: string; date: string; start: string; end: string },
): BatchExpenseRow[] {
  const rows = grid.filter((row) =>
    row.some((cell) => String(cell ?? "").trim()),
  );
  if (rows.length < 2)
    throw new Error("No expense rows / Không có dòng khoản chi.");
  const header = rows[0]!.map((x) =>
    String(x ?? "")
      .replace(/^\uFEFF/, "")
      .trim()
      .toLowerCase(),
  );
  if (
    new Set(header).size !== header.length ||
    !["title", "amount"].every((key) => header.includes(key)) ||
    header.some((key) => !(IMPORT_COLUMNS as readonly string[]).includes(key))
  )
    throw new Error(
      "Use the Voyara template columns / Dùng đúng cột trong mẫu Voyara.",
    );
  if (rows.length - 1 > MAX_EXPENSE_BATCH)
    throw new Error(
      `Maximum ${MAX_EXPENSE_BATCH} rows per import / Tối đa ${MAX_EXPENSE_BATCH} dòng mỗi lần.`,
    );
  return rows.slice(1).map((cells, i) => {
    if (
      cells.length > header.length &&
      cells.slice(header.length).some(Boolean)
    )
      throw new Error(`Row ${i + 2}: extra columns / Thừa cột.`);
    const record = Object.fromEntries(
      header.map((name, index) => [
        name,
        cells[index] instanceof Date
          ? (cells[index] as Date).toISOString().slice(0, 10)
          : String(cells[index] ?? "").trim(),
      ]),
    );
    const date = record.date || defaults.date;
    const row = batchRowSchema.safeParse({
      title: record.title,
      amount: record.amount,
      currency: record.currency || defaults.currency,
      category: record.category || "other",
      date,
      stage: record.stage || stageForDate(date, defaults.start, defaults.end),
      home_paid: record.home_paid || "",
      rate: record.rate || "",
      payer_name: record.payer_name || "",
      note: record.note || "",
    });
    if (!row.success)
      throw new Error(
        `Row ${i + 2}: ${row.error.issues[0]?.message || "invalid data"}`,
      );
    return row.data;
  });
}
