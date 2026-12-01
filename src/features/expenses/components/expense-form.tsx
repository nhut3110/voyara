"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Loader2,
  Check,
  CalendarDays,
  ImagePlus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { MoneyInput } from "@/components/shared/money-input";
import { CurrencyCombobox } from "@/components/shared/currency-combobox";
import { CategoryPicker } from "@/components/shared/category-picker";
import { PayerPicker } from "@/components/shared/payer-picker";
import {
  FxConversionFields,
  type FxConversionState,
  type ScopedFxQuoteResponse,
} from "@/components/shared/fx-conversion-fields";
import { OptionalFields } from "@/components/shared/optional-fields";
import { ImageCaptureField } from "@/components/shared/image-capture-field";
import { useAppLocale, useAppTranslations } from "@/i18n/client";
import {
  apiFetch,
  ClientApiError,
  createClientIdempotencyKey,
} from "@/lib/api-client";
import {
  minorToMajorDecimalString,
  parseMajorInputToMinor,
  type ExpenseStage,
  type FxMode,
} from "@/lib/money";
import type { PayerInputWire } from "@/lib/payer-and-note";

export interface ExpenseFormSpaceContext {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  timezone: string;
  home_currency_code: string;
  home_currency_scale: number;
  default_currency_code: string;
  trip_currencies: string[];
  members: Array<{
    user_id: string;
    display_name: string;
  }>;
}

export interface ExistingExpenseForEdit {
  id: string;
  version: number;
  title: string;
  category_slug: string;
  expense_date: string;
  expense_stage: ExpenseStage;
  payer_kind: "member" | "external";
  payer_user_id: string | null;
  payer_name: string | null;
  foreign_currency_code: string;
  foreign_currency_scale: number;
  amount_foreign_minor: string;
  amount_home_minor: string;
  fx_mode: FxMode;
  rate_home_per_foreign: string;
  attachment_id: string | null;
  note: string | null;
}

function inferDefaultStage(
  todayYmd: string,
  startDate: string,
  endDate: string
): ExpenseStage {
  if (todayYmd < startDate) return "preparation";
  if (todayYmd > endDate) return "after_trip";
  return "during_trip";
}

export function ExpenseForm({
  space,
  actorUserId,
  todayInSpaceTimezone,
  existing,
  onSuccess,
  frequentCategories,
}: {
  space: ExpenseFormSpaceContext;
  actorUserId: string;
  todayInSpaceTimezone: string;
  existing?: ExistingExpenseForEdit;
  onSuccess?: (expenseId: string) => void;
  frequentCategories?: string[];
}) {
  const [saveAnother, setSaveAnother] = React.useState(false);
  const router = useRouter();
  const locale = useAppLocale();
  const isEn = locale === "en";
  const tExp = useAppTranslations("expenses");
  const tCommon = useAppTranslations("common");
  const amountInputRef = React.useRef<HTMLInputElement>(null);

  const initialStage =
    existing?.expense_stage ??
    inferDefaultStage(todayInSpaceTimezone, space.start_date, space.end_date);

  const initialCurrency =
    existing?.foreign_currency_code ??
    (initialStage === "during_trip"
      ? space.default_currency_code
      : space.home_currency_code);

  const [expenseStage, setExpenseStage] =
    React.useState<ExpenseStage>(initialStage);
  const [foreignCurrency, setForeignCurrency] =
    React.useState<string>(initialCurrency);
  const [currencyTouchedByUser, setCurrencyTouchedByUser] = React.useState(
    Boolean(existing)
  );

  const [amountRaw, setAmountRaw] = React.useState(() =>
    existing
      ? minorToMajorDecimalString(
          existing.amount_foreign_minor,
          existing.foreign_currency_scale
        )
      : ""
  );
  const [amountMinor, setAmountMinor] = React.useState<string | null>(
    existing?.amount_foreign_minor ?? null
  );

  const [categorySlug, setCategorySlug] = React.useState(
    existing?.category_slug ?? "restaurants"
  );
  const [title, setTitle] = React.useState(existing?.title ?? "");
  const [expenseDate, setExpenseDate] = React.useState(
    existing?.expense_date ?? todayInSpaceTimezone
  );

  const [payer, setPayer] = React.useState<PayerInputWire>(() => {
    if (existing) {
      return existing.payer_kind === "member" && existing.payer_user_id
        ? {
            kind: "member",
            member_user_id: existing.payer_user_id,
            name: null,
          }
        : {
            kind: "external",
            member_user_id: null,
            name: existing.payer_name ?? "",
          };
    }
    return { kind: "member", member_user_id: actorUserId, name: null };
  });

  const [fxState, setFxState] = React.useState<FxConversionState>(() => {
    if (existing && existing.fx_mode === "home_paid") {
      return {
        activeSource: "home_paid",
        homePaidRaw: minorToMajorDecimalString(
          existing.amount_home_minor,
          space.home_currency_scale
        ),
        manualRateRaw: "",
        acceptStale: false,
      };
    }
    if (existing && existing.fx_mode === "manual_rate") {
      return {
        activeSource: "manual_rate",
        homePaidRaw: "",
        manualRateRaw: existing.rate_home_per_foreign,
        acceptStale: false,
      };
    }
    return {
      activeSource: "api_quote",
      homePaidRaw: "",
      manualRateRaw: "",
      acceptStale: false,
    };
  });

  const [quote, setQuote] = React.useState<ScopedFxQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = React.useState(false);
  const [quoteError, setQuoteError] = React.useState<string | null>(null);

  const [attachmentId, setAttachmentId] = React.useState<string | null>(
    existing?.attachment_id ?? null
  );
  const [note, setNote] = React.useState(existing?.note ?? "");
  const [ackStageMismatch, setAckStageMismatch] = React.useState(false);
  const [detailsOpen, setDetailsOpen] = React.useState(Boolean(existing));

  const [submitting, setSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [versionConflictLatest, setVersionConflictLatest] =
    React.useState<ExistingExpenseForEdit | null>(null);
  const idempotencyKeyRef = React.useRef<string>(createClientIdempotencyKey());

  const fetchQuote = React.useCallback(async () => {
    const f = foreignCurrency.toUpperCase();
    const h = space.home_currency_code.toUpperCase();
    if (f === h || !/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) {
      setQuote(null);
      setQuoteError(null);
      return;
    }

    setQuoteLoading(true);
    setQuoteError(null);
    try {
      const res = await apiFetch<{ quote: ScopedFxQuoteResponse }>(
        `/api/v1/spaces/${encodeURIComponent(space.id)}/fx/quotes`,
        {
          method: "POST",
          body: { foreign_currency: f, expense_date: expenseDate },
        }
      );
      setQuote(res.quote);
    } catch (err) {
      setQuote(null);
      setQuoteError(
        err instanceof Error
          ? err.message
          : "Không lấy được tỉ giá tham khảo tự động."
      );
    } finally {
      setQuoteLoading(false);
    }
  }, [foreignCurrency, space.home_currency_code, space.id, expenseDate]);

  React.useEffect(() => {
    const f = foreignCurrency.toUpperCase();
    const h = space.home_currency_code.toUpperCase();
    if (f === h || !/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) {
      return;
    }

    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setQuoteLoading(true);
      setQuoteError(null);
      try {
        const res = await apiFetch<{ quote: ScopedFxQuoteResponse }>(
          `/api/v1/spaces/${encodeURIComponent(space.id)}/fx/quotes`,
          {
            method: "POST",
            body: { foreign_currency: f, expense_date: expenseDate },
          }
        );
        if (!cancelled) setQuote(res.quote);
      } catch (err) {
        if (!cancelled) {
          setQuote(null);
          setQuoteError(
            err instanceof Error
              ? err.message
              : "Không lấy được tỉ giá tham khảo tự động."
          );
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [foreignCurrency, space.home_currency_code, space.id, expenseDate]);

  const hasStageDateMismatch =
    (expenseStage === "during_trip" &&
      (expenseDate < space.start_date || expenseDate > space.end_date)) ||
    (expenseStage === "preparation" && expenseDate > space.end_date) ||
    (expenseStage === "after_trip" && expenseDate < space.start_date);

  const handleStageChange = (nextStage: ExpenseStage) => {
    setExpenseStage(nextStage);
    if (!currencyTouchedByUser && !existing) {
      setForeignCurrency(
        nextStage === "during_trip"
          ? space.default_currency_code
          : space.home_currency_code
      );
    }
  };

  const executeSave = async (overrideVersion?: number) => {
    if (!amountMinor) {
      setSubmitError(
        isEn
          ? "Please enter a valid amount greater than 0."
          : "Vui lòng nhập số tiền hợp lệ lớn hơn 0."
      );
      amountInputRef.current?.focus();
      return;
    }
    if (!title.trim()) {
      setSubmitError(
        isEn ? "Please enter an expense title." : "Vui lòng nhập tên khoản chi."
      );
      return;
    }
    if (hasStageDateMismatch && !ackStageMismatch) {
      setDetailsOpen(true);
      setSubmitError(
        isEn
          ? "This date falls outside your trip schedule. Please confirm the stage below."
          : "Khoản chi nằm ngoài ngày lịch trình. Vui lòng tích xác nhận bên dưới."
      );
      return;
    }

    const fCode = foreignCurrency.toUpperCase();
    const hCode = space.home_currency_code.toUpperCase();
    let fxWire: {
      mode: FxMode;
      home_paid_minor?: string | null;
      rate_home_per_foreign?: string | null;
      quote_id?: string | null;
      accept_stale?: boolean;
    };

    if (fCode === hCode) {
      fxWire = { mode: "identity" };
    } else if (
      fxState.activeSource === "home_paid" &&
      fxState.homePaidRaw.trim()
    ) {
      const hMinor = parseMajorInputToMinor(fxState.homePaidRaw.trim(), hCode, {
        strictAmbiguity: true,
        locale: "vi-VN",
      });
      fxWire = { mode: "home_paid", home_paid_minor: hMinor };
    } else if (
      fxState.activeSource === "manual_rate" &&
      fxState.manualRateRaw.trim()
    ) {
      fxWire = {
        mode: "manual_rate",
        rate_home_per_foreign: fxState.manualRateRaw.trim().replace(",", "."),
      };
    } else {
      if (!quote?.quote_id) {
        setSubmitError(
          isEn
            ? "Automatic FX rate unavailable. Expand conversion settings to enter a rate manually."
            : "Chưa có tỉ giá tự động. Hãy mở mục Tùy chỉnh tỉ giá để nhập tay."
        );
        return;
      }
      fxWire = {
        mode: "api_quote",
        quote_id: quote.quote_id,
        accept_stale: fxState.acceptStale,
      };
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      if (existing) {
        const updated = await apiFetch<{ expense: { id: string } }>(
          `/api/v1/spaces/${encodeURIComponent(space.id)}/expenses/${encodeURIComponent(existing.id)}`,
          {
            method: "PATCH",
            body: {
              expected_version: overrideVersion ?? existing.version,
              title: title.trim(),
              category_slug: categorySlug,
              expense_date: expenseDate,
              expense_stage: expenseStage,
              acknowledge_stage_date_mismatch: ackStageMismatch,
              payer,
              foreign_currency: fCode,
              amount_foreign_minor: amountMinor,
              fx_input: fxWire,
              attachment_id: attachmentId,
              note: note.trim() || null,
            },
          }
        );
        toast.success(isEn ? "Expense updated." : "Đã cập nhật khoản chi.");
        onSuccess?.(updated.expense.id);
        router.push(
          `/s/${encodeURIComponent(space.id)}/expenses/${encodeURIComponent(updated.expense.id)}`
        );
        router.refresh();
      } else {
        const created = await apiFetch<{ expense: { id: string } }>(
          `/api/v1/spaces/${encodeURIComponent(space.id)}/expenses`,
          {
            method: "POST",
            idempotencyKey: idempotencyKeyRef.current,
            body: {
              title: title.trim(),
              category_slug: categorySlug,
              expense_date: expenseDate,
              expense_stage: expenseStage,
              acknowledge_stage_date_mismatch: ackStageMismatch,
              payer,
              foreign_currency: fCode,
              amount_foreign_minor: amountMinor,
              fx_input: fxWire,
              attachment_id: attachmentId,
              note: note.trim() || null,
            },
          }
        );
        toast.success(isEn ? "Expense saved!" : "Đã lưu khoản chi!");
        idempotencyKeyRef.current = createClientIdempotencyKey();
        onSuccess?.(created.expense.id);
        if (saveAnother) {
          setAmountRaw(""); setAmountMinor(null); setTitle(""); setNote(""); setAttachmentId(null);
          setFxState({activeSource:"api_quote",homePaidRaw:"",manualRateRaw:"",acceptStale:false});
          setAckStageMismatch(false);
          requestAnimationFrame(() => amountInputRef.current?.focus());
        } else {
          router.push(`/s/${encodeURIComponent(space.id)}/expenses`);
          router.refresh();
        }
      }
    } catch (err) {
      if (
        err instanceof ClientApiError &&
        err.code === "VERSION_CONFLICT" &&
        existing
      ) {
        try {
          const latest = await apiFetch<{ expense: ExistingExpenseForEdit }>(
            `/api/v1/spaces/${encodeURIComponent(space.id)}/expenses/${encodeURIComponent(existing.id)}`
          );
          setVersionConflictLatest(latest.expense);
        } catch {
          // Ignore secondary fetch error
        }
      }
      setSubmitError(
        err instanceof Error
          ? err.message
          : isEn
            ? "Unable to save expense. Your input has been preserved."
            : "Không thể lưu khoản chi. Dữ liệu bạn nhập vẫn được giữ nguyên."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const quickCurrencyCodes = Array.from(
    new Set([
      space.default_currency_code,
      space.home_currency_code,
      ...space.trip_currencies,
    ])
  );

  const stageLabels: Record<ExpenseStage, string> = {
    preparation: tCommon("stagePrep"),
    during_trip: tCommon("stageDuring"),
    after_trip: tCommon("stageAfter"),
  };

  const payerSummary =
    payer.kind === "external"
      ? payer.name?.trim() || tCommon("other")
      : payer.member_user_id === actorUserId
        ? tCommon("you")
        : space.members.find((m) => m.user_id === payer.member_user_id)
            ?.display_name ?? "";

  const dateSummary =
    expenseDate === todayInSpaceTimezone ? tCommon("today") : expenseDate;
  const mediaSummary = attachmentId
    ? note.trim()
      ? `${tExp("hasReceipt")} · ${tExp("hasNote")}`
      : tExp("hasReceipt")
    : note.trim()
      ? tExp("hasNote")
      : tExp("noExtras");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void executeSave();
      }}
      className="flex max-w-[600px] flex-col gap-3.5"
    >
      {/* Priority Zone: Amount, Currency, Title, Category */}
      <div className="liquid-glass liquid-interactive flex flex-col gap-4 rounded-3xl p-4 sm:p-5">
        <MoneyInput
          id="expense-amount"
          label={tExp("amountLabel")}
          currencyCode={foreignCurrency}
          value={amountRaw}
          required
          hero
          validateEmptyOnBlur={false}
          inputRef={amountInputRef}
          onChange={(raw, minor) => {
            setAmountRaw(raw);
            setAmountMinor(minor);
            if (submitError) setSubmitError(null);
          }}
        />

        <CurrencyCombobox
          id="expense-currency"
          label={tExp("currencyLabel")}
          value={foreignCurrency}
          quickCodes={quickCurrencyCodes}
          onChange={(code) => {
            setCurrencyTouchedByUser(true);
            setForeignCurrency(code);
          }}
        />

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="expense-title">{tExp("titleLabel")} *</Label>
          <Input
            id="expense-title"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tExp("titlePlaceholder")}
          />
        </div>

        <CategoryPicker
          id="expense-category"
          frequentSlugs={frequentCategories}
          value={categorySlug}
          onChange={setCategorySlug}
          onPickedFocusAmount={() => {
            if (!amountRaw.trim()) {
              amountInputRef.current?.focus();
            }
          }}
        />
      </div>

      {/* Collapsible FX Conversion Strip (auto-opens on override/error/stale) */}
      <FxConversionFields
        collapsible
        foreignCurrency={foreignCurrency}
        homeCurrency={space.home_currency_code}
        amountForeignMinor={amountMinor}
        quote={quote}
        quoteLoading={quoteLoading}
        quoteError={quoteError}
        onRetryQuote={() => void fetchQuote()}
        state={fxState}
        onStateChange={setFxState}
      />

      {/* Accordion 1: Date, Payer & Stage (smart defaults already filled!) */}
      <OptionalFields
        title={tExp("datePayerStage")}
        icon={<CalendarDays className="size-4" />}
        summary={`${dateSummary} · ${payerSummary} · ${stageLabels[expenseStage]}`}
        open={detailsOpen || hasStageDateMismatch}
        onOpenChange={setDetailsOpen}
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="expense-date">{tExp("dateLabel")}</Label>
            <Input
              id="expense-date"
              type="date"
              max={todayInSpaceTimezone}
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="expense-stage">{tExp("stageLabel")}</Label>
            <Select
              value={expenseStage}
              onValueChange={(v) => handleStageChange(v as ExpenseStage)}
            >
              <SelectTrigger id="expense-stage">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["preparation", "during_trip", "after_trip"] as const).map(
                  (st) => (
                    <SelectItem key={st} value={st}>
                      {stageLabels[st]}
                    </SelectItem>
                  )
                )}
              </SelectContent>
            </Select>
          </div>
        </div>

        {hasStageDateMismatch && (
          <div className="flex items-start gap-3 rounded-2xl border border-warning-foreground/30 bg-warning p-3 text-sm text-warning-foreground">
            <Checkbox
              id="ack-stage-mismatch"
              checked={ackStageMismatch}
              onCheckedChange={(c) => setAckStageMismatch(Boolean(c))}
            />
            <Label
              htmlFor="ack-stage-mismatch"
              className="cursor-pointer leading-snug font-medium"
            >
              {expenseDate} ({space.start_date} – {space.end_date}) ·{" "}
              <strong>{stageLabels[expenseStage]}</strong>
            </Label>
          </div>
        )}

        <PayerPicker
          id="expense-payer"
          actorUserId={actorUserId}
          members={space.members}
          value={payer}
          onChange={setPayer}
        />
      </OptionalFields>

      {/* Accordion 2: Photo & Note */}
      <OptionalFields
        title={tExp("receiptNote")}
        icon={<ImagePlus className="size-4" />}
        summary={mediaSummary}
        defaultOpen={Boolean(attachmentId || note.trim())}
      >
        <ImageCaptureField
          spaceId={space.id}
          purpose="expense_memory"
          attachmentId={attachmentId}
          onChange={setAttachmentId}
          onSaveWithoutPhotoRequested={() => void executeSave()}
        />

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="expense-note">{tExp("noteLabel")}</Label>
          <Textarea
            id="expense-note"
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={tExp("notePlaceholder")}
          />
        </div>
      </OptionalFields>

      {versionConflictLatest && (
        <Alert className="rounded-2xl border-warning-foreground/30 bg-warning text-warning-foreground">
          <AlertTriangle className="size-4" />
          <AlertTitle>v{versionConflictLatest.version}</AlertTitle>
          <AlertDescription className="mt-2 flex flex-col gap-2 text-sm">
            <span>
              <strong>{versionConflictLatest.title}</strong> (
              {versionConflictLatest.expense_date})
            </span>
            <Button
              type="button"
              variant="default"
              onClick={() => void executeSave(versionConflictLatest.version)}
              className="w-fit rounded-full"
            >
              v{versionConflictLatest.version}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {submitError && (
        <Alert variant="destructive" className="rounded-2xl">
          <AlertTriangle className="size-4" />
          <AlertDescription>{submitError}</AlertDescription>
        </Alert>
      )}

      {!existing && <Button type="button" variant={saveAnother ? "secondary" : "ghost"} aria-pressed={saveAnother} onClick={() => setSaveAnother(v => !v)}>{isEn ? "Keep adding after save" : "Lưu xong nhập tiếp"}{saveAnother ? " ✓" : ""}</Button>}
      <div className="grid grid-cols-3 gap-2.5 pt-1 sm:flex sm:justify-end">
        <Button
          type="button"
          variant="outline"
          disabled={submitting}
          onClick={() => router.back()}
          className="col-span-1 min-h-12 rounded-full sm:px-5"
        >
          {tCommon("cancel")}
        </Button>
        <Button
          type="submit"
          size="lg"
          disabled={submitting}
          aria-busy={submitting}
          className="col-span-2 min-h-12 gap-2 rounded-full text-base shadow-md sm:px-7"
        >
          {submitting ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-4" aria-hidden="true" />
          )}
          <span>{existing ? tExp("saveUpdate") : tExp("saveCreate")}</span>
        </Button>
      </div>
    </form>
  );
}
