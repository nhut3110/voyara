"use client";
import * as React from "react";
import {
  Plus,
  Copy,
  Trash2,
  Upload,
  Download,
  ListPlus,
  ReceiptText,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { ExpenseForm, type ExpenseFormSpaceContext } from "./expense-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import Decimal from "decimal.js";
import { PayerPicker } from "@/components/shared/payer-picker";
import { CategoryPicker } from "@/components/shared/category-picker";
import { CurrencyCombobox } from "@/components/shared/currency-combobox";
import { GoogleSheetsPicker } from "@/components/shared/google-sheets-picker";
import {
  apiFetch,
  createClientIdempotencyKey,
  ClientApiError,
} from "@/lib/api-client";
import {
  IMPORT_COLUMNS,
  MAX_EXPENSE_BATCH,
  rowsFromGrid,
  batchRowSchema,
  stageForDate,
  validateBatchRow,
  type BatchExpenseRow,
} from "@/lib/expense-import";
import { useAppLocale } from "@/i18n/client";

type Draft = BatchExpenseRow & { key: string };
export function ExpenseEntry(props: {
  space: ExpenseFormSpaceContext;
  actorUserId: string;
  todayInSpaceTimezone: string;
  frequentCategories?: string[];
}) {
  const { space, todayInSpaceTimezone: today } = props;
  const en = useAppLocale() === "en";
  const text = (vi: string, eng: string) => (en ? eng : vi);
  const [mode, setMode] = React.useState("single");
  const [currency, setCurrency] = React.useState(space.default_currency_code);
  const [date, setDate] = React.useState(today);
  // Defaults are applied to new rows; existing rows never silently change.
  const makeRow = (): Draft => ({
    title: "",
    amount: "",
    currency,
    category: "restaurants",
    date,
    stage: stageForDate(date, space.start_date, space.end_date),
    home_paid: "",
    rate: "",
    payer_name: "",
    note: "",
    acknowledge_stage_mismatch: false,
    accept_stale: false,
    key: createClientIdempotencyKey(),
  });
  const [rows, setRows] = React.useState<Draft[]>([]);
  const [open, setOpen] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [rowErrors, setRowErrors] = React.useState<Record<string, string>>({});
  const totals = new Map<string, Decimal>();
  for (const row of rows) {
    if (/^\d+(?:[.,]\d+)?$/.test(row.amount))
      totals.set(
        row.currency,
        (totals.get(row.currency) ?? new Decimal(0)).add(
          row.amount.replace(",", "."),
        ),
      );
  }
  const attempt = React.useRef<{ payload: string; key: string } | null>(null);
  const lock = React.useRef(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  function patch(key: string, change: Partial<BatchExpenseRow>) {
    setRows((old) => old.map((r) => (r.key === key ? { ...r, ...change } : r)));
    setError("");
    setRowErrors({});
  }
  function append(source?: Draft) {
    if (rows.length >= MAX_EXPENSE_BATCH) return;
    const row = source
      ? { ...source, key: createClientIdempotencyKey() }
      : makeRow();
    setRows((old) => (old.length < MAX_EXPENSE_BATCH ? [...old, row] : old));
    setOpen(row.key);
    requestAnimationFrame(() =>
      document.getElementById(`title-${row.key}`)?.focus(),
    );
  }
  function accept(grid: unknown[][]) {
    const parsed = rowsFromGrid(grid, {
      currency,
      date,
      start: space.start_date,
      end: space.end_date,
    });
    setRows(
      parsed.map((row) => ({ ...row, key: createClientIdempotencyKey() })),
    );
    setOpen(null);
    setError("");
    setRowErrors({});
  }
  async function loadFile(file: File) {
    if (lock.current) return;
    setBusy(true);
    setError("");
    try {
      if (file.size > 2 * 1024 * 1024)
        throw new Error(text("Tệp tối đa 2 MB.", "Maximum file size: 2 MB."));
      if (/\.csv$/i.test(file.name)) {
        const Papa = (await import("papaparse")).default;
        const result = Papa.parse<string[]>(await file.text(), {
          skipEmptyLines: "greedy",
        });
        if (result.errors.length) throw new Error(result.errors[0]!.message);
        accept(result.data);
      } else if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        accept(await readSheet(file));
      } else
        throw new Error(
          text("Chọn tệp .csv hoặc .xlsx.", "Choose a .csv or .xlsx file."),
        );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  function template() {
    const blob = new Blob(
      [
        "\uFEFF" +
          IMPORT_COLUMNS.join(",") +
          "\r\n" +
          [
            "Lunch",
            "100",
            currency,
            "restaurants",
            date,
            stageForDate(date, space.start_date, space.end_date),
            "",
            "",
            "",
            "",
          ].join(",") +
          "\r\n",
      ],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "voyara-expenses.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  async function save() {
    if (lock.current || !rows.length) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setRowErrors({});
    try {
      const data = rows.map(({ key, ...row }, index) => {
        void key;
        const result = batchRowSchema.safeParse(row);
        if (!result.success)
          throw new Error(
            `${index + 1}: ${text("Điền tên và số tiền hợp lệ.", "Enter a title and valid amount.")}`,
          );
        validateBatchRow(result.data, space.home_currency_code);
        return result.data;
      });
      const payload = JSON.stringify(data);
      if (!attempt.current || attempt.current.payload !== payload)
        attempt.current = { payload, key: createClientIdempotencyKey() };
      const result = await apiFetch<{ count: number }>(
        `/api/v1/spaces/${space.id}/expenses/batch`,
        {
          method: "POST",
          body: { rows: data },
          idempotencyKey: attempt.current.key,
        },
      );
      toast.success(
        text(
          `Đã lưu ${result.count} khoản chi`,
          `Saved ${result.count} expenses`,
        ),
      );
      setRows([]);
      setOpen(null);
      attempt.current = null;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
      if (e instanceof ClientApiError) setRowErrors(e.fieldErrors ?? {});
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <div className="min-w-0 space-y-5">
      <Tabs
        value={mode}
        onValueChange={(v) => {
          setMode(v);
          if (v === "bulk") setRows((old) => (old.length ? old : [makeRow()]));
        }}
      >
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="single" className="min-h-11 px-2">
            <ReceiptText className="size-4" />
            {text("Một khoản", "Single")}
          </TabsTrigger>
          <TabsTrigger value="bulk" className="min-h-11 px-2">
            <ListPlus className="size-4" />
            {text("Nhiều khoản", "Bulk")}
          </TabsTrigger>
          <TabsTrigger value="import" className="min-h-11 px-2">
            <Upload className="size-4" />
            {text("Nhập tệp", "Import")}
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="single"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <ExpenseForm {...props} />
        </TabsContent>
        <TabsContent
          value={mode === "single" ? "bulk" : mode}
          forceMount
          className="space-y-5 data-[state=inactive]:hidden"
        >
          <fieldset disabled={busy} className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="batch-date">
                {text("Ngày mặc định", "Default date")}
              </Label>
              <Input
                id="batch-date"
                type="date"
                max={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <CurrencyCombobox
                compact
                id="batch-currency"
                label={text("Tiền tệ mặc định", "Default currency")}
                value={currency}
                onChange={setCurrency}
              />
            </div>
          </fieldset>
          {mode === "import" && (
            <div className="space-y-3 rounded-2xl border border-dashed border-border p-4">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={template}>
                  <Download className="size-4" />
                  {text("Tải mẫu CSV", "CSV template")}
                </Button>
                <Button
                  onClick={() => fileRef.current?.click()}
                  disabled={busy}
                >
                  <Upload className="size-4" />
                  {text("Chọn CSV / Excel", "CSV / Excel")}
                </Button>
                <GoogleSheetsPicker
                  spaceId={space.id}
                  disabled={busy}
                  onSelected={async (file) => {
                    try {
                      const result = await apiFetch<{ grid: unknown[][] }>(
                        `/api/v1/spaces/${space.id}/expenses/import-sheet`,
                        { method: "POST", body: { spreadsheetId: file.id } },
                      );
                      accept(result.grid);
                    } catch (e) {
                      setError(
                        e instanceof Error ? e.message : "Import failed",
                      );
                    }
                  }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {text(
                  "CSV hoặc .xlsx · 2 MB · tối đa 25 dòng · xem lại trước khi lưu",
                  "CSV or .xlsx · 2 MB · up to 25 rows · review before saving",
                )}
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.xlsx"
                className="sr-only"
                aria-label="CSV / Excel"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void loadFile(f);
                }}
              />
            </div>
          )}
          <div className="space-y-3">
            {rows.map((row, i) => (
              <section
                key={row.key}
                className="min-w-0 rounded-2xl border border-border bg-card p-3 motion-safe:animate-fade-in"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setOpen(open === row.key ? null : row.key)}
                    aria-expanded={open === row.key}
                    className="h-auto min-h-11 min-w-0 flex-1 justify-start whitespace-normal px-2 text-left"
                  >
                    {i + 1}. {row.title || text("Khoản chi mới", "New expense")}
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={text("Nhân bản khoản chi", "Duplicate expense")}
                    disabled={busy || rows.length >= MAX_EXPENSE_BATCH}
                    onClick={() => append(row)}
                  >
                    <Copy className="size-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={text("Xóa dòng", "Remove row")}
                    disabled={busy}
                    onClick={() =>
                      setRows((old) => old.filter((r) => r.key !== row.key))
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <fieldset disabled={busy} className="space-y-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] gap-2">
                    <Input
                      id={`title-${row.key}`}
                      aria-required="true"
                      aria-label={text("Tên khoản chi", "Expense title")}
                      placeholder={text("Ăn trưa, taxi…", "Lunch, taxi…")}
                      value={row.title}
                      maxLength={120}
                      onChange={(e) =>
                        patch(row.key, { title: e.target.value })
                      }
                    />
                    <div className="relative">
                      <Input
                        aria-required="true"
                        aria-label={`${text("Số tiền", "Amount")} ${row.currency}`}
                        inputMode="decimal"
                        placeholder="0"
                        className="pr-14 tabular-nums"
                        value={row.amount}
                        onChange={(e) =>
                          patch(row.key, { amount: e.target.value })
                        }
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                        {row.currency}
                      </span>
                    </div>
                  </div>
                  <CategoryPicker
                    frequentSlugs={props.frequentCategories}
                    id={`cat-${row.key}`}
                    value={row.category}
                    onChange={(category) => patch(row.key, { category })}
                  />
                  {open === row.key && (
                    <div className="space-y-3 border-t border-border pt-3">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label htmlFor={`date-${row.key}`}>
                            {text("Ngày", "Date")}
                          </Label>
                          <Input
                            id={`date-${row.key}`}
                            type="date"
                            max={today}
                            value={row.date}
                            onChange={(e) =>
                              patch(row.key, {
                                date: e.target.value,
                                stage: stageForDate(
                                  e.target.value,
                                  space.start_date,
                                  space.end_date,
                                ),
                              })
                            }
                          />
                        </div>
                        <div>
                          <CurrencyCombobox
                            compact
                            id={`currency-${row.key}`}
                            label={text("Tiền tệ", "Currency")}
                            value={row.currency}
                            onChange={(v) =>
                              patch(row.key, {
                                currency: v,
                                home_paid: "",
                                rate: "",
                              })
                            }
                          />
                        </div>
                      </div>
                      {row.currency !== space.home_currency_code && (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <Label htmlFor={`paid-${row.key}`}>
                              {space.home_currency_code}
                            </Label>
                            <Input
                              id={`paid-${row.key}`}
                              inputMode="decimal"
                              placeholder={text("Tiền thực trả", "Home paid")}
                              value={row.home_paid}
                              onChange={(e) =>
                                patch(row.key, {
                                  home_paid: e.target.value,
                                  rate: "",
                                })
                              }
                            />
                          </div>
                          <div>
                            <Label htmlFor={`rate-${row.key}`}>
                              {text("Tỷ giá", "Rate")}
                            </Label>
                            <Input
                              id={`rate-${row.key}`}
                              inputMode="decimal"
                              placeholder={text("Tự động", "Automatic")}
                              value={row.rate}
                              onChange={(e) =>
                                patch(row.key, {
                                  rate: e.target.value,
                                  home_paid: "",
                                })
                              }
                            />
                          </div>
                        </div>
                      )}
                      <PayerPicker
                        id={`payer-${row.key}`}
                        actorUserId={props.actorUserId}
                        members={space.members}
                        value={
                          row.payer ??
                          (row.payer_name
                            ? {
                                kind: "external",
                                name: row.payer_name,
                                member_user_id: null,
                              }
                            : {
                                kind: "member",
                                member_user_id: props.actorUserId,
                                name: null,
                              })
                        }
                        onChange={(payer) =>
                          patch(row.key, { payer, payer_name: "" })
                        }
                      />
                      <Textarea
                        aria-label={text("Ghi chú", "Note")}
                        placeholder={text("Ghi chú", "Note")}
                        value={row.note}
                        maxLength={2000}
                        onChange={(e) =>
                          patch(row.key, { note: e.target.value })
                        }
                      />
                    </div>
                  )}
                </fieldset>
                {rowErrors[`rows.${i}`] && (
                  <p role="alert" className="mt-2 text-sm text-destructive">
                    {rowErrors[`rows.${i}`]}
                  </p>
                )}
              </section>
            ))}
          </div>
          <Button
            variant="outline"
            className="w-full border-dashed"
            disabled={busy || rows.length >= MAX_EXPENSE_BATCH}
            onClick={() => append()}
          >
            <Plus className="size-4" />
            {text("Thêm dòng", "Add row")} · {rows.length}/{MAX_EXPENSE_BATCH}
          </Button>
          {rows.length > 0 && (
            <div className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-sm font-medium tabular-nums">
              {[...totals].map(([code, total]) => (
                <span key={code}>
                  {total.toFixed()} {code}
                </span>
              ))}
            </div>
          )}
          {error && (
            <p role="alert" className="break-words text-sm text-destructive">
              {error}
            </p>
          )}
          {rows.length > 0 && (
            <div className="sticky bottom-24 z-10 rounded-2xl border border-border bg-background/95 p-3 backdrop-blur sm:bottom-4">
              <Button
                className="w-full min-h-12"
                onClick={() => void save()}
                disabled={busy}
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                {text(
                  `Lưu ${rows.length} khoản chi`,
                  `Save ${rows.length} expenses`,
                )}
              </Button>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
