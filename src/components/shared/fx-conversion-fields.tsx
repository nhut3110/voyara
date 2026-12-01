"use client";

import * as React from "react";
import Decimal from "decimal.js";
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { MoneyDisplay } from "@/components/shared/money-display";
import { getCurrencyByCode } from "@/lib/catalogs";
import { useAppLocale } from "@/i18n/client";
import {
  formatDisplayRate,
  formatMinorAmount,
  parseMajorInputToMinor,
  validateRateString,
  type FxMode,
} from "@/lib/money";

export interface ScopedFxQuoteResponse {
  quote_id: string | null;
  mode: "identity" | "api_quote";
  base_currency: string;
  quote_currency: string;
  requested_date: string;
  observed_date: string;
  rate: string;
  provider: string;
  observed_lag_hours?: number;
  stale_confirmation_required?: boolean;
}

export interface FxConversionState {
  activeSource: "api_quote" | "home_paid" | "manual_rate";
  homePaidRaw: string;
  manualRateRaw: string;
  acceptStale: boolean;
}

interface FxConversionFieldsProps {
  foreignCurrency: string;
  homeCurrency: string;
  amountForeignMinor: string | null;
  quote: ScopedFxQuoteResponse | null;
  quoteLoading: boolean;
  quoteError: string | null;
  onRetryQuote: () => void;
  state: FxConversionState;
  onStateChange: (next: FxConversionState) => void;
  disabled?: boolean;
  collapsible?: boolean;
}

export function FxConversionFields({
  foreignCurrency,
  homeCurrency,
  amountForeignMinor,
  quote,
  quoteLoading,
  quoteError,
  onRetryQuote,
  state,
  onStateChange,
  disabled,
  collapsible = false,
}: FxConversionFieldsProps) {
  const locale = useAppLocale();
  const isEn = locale === "en";
  const fCode = foreignCurrency.toUpperCase();
  const hCode = homeCurrency.toUpperCase();
  const isIdentity = fCode === hCode;

  const foreignEntry = getCurrencyByCode(fCode);
  const homeEntry = getCurrencyByCode(hCode);
  const fScale = foreignEntry?.minor_units ?? 2;
  const hScale = homeEntry?.minor_units ?? 0;

  const hasUserOverride =
    (state.activeSource === "home_paid" && state.homePaidRaw.trim() !== "") ||
    (state.activeSource === "manual_rate" && state.manualRateRaw.trim() !== "");

  const mustStayOpen = Boolean(
    hasUserOverride || quoteError || quote?.stale_confirmation_required
  );
  const [userExpanded, setUserExpanded] = React.useState(false);
  const isOpen = !collapsible || mustStayOpen || userExpanded;

  if (isIdentity) {
    return (
      <div className="liquid-card flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-medium text-foreground">
        <span className="flex items-center gap-2">
          <CheckCircle2
            className="size-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span>
            {isEn
              ? `Recorded directly in ${hCode} (1:1)`
              : `Ghi trực tiếp bằng ${hCode} (1:1)`}
          </span>
        </span>
        {amountForeignMinor && (
          <MoneyDisplay
            minor={amountForeignMinor}
            currencyCode={hCode}
            variant="subtle"
            className="font-semibold text-foreground"
          />
        )}
      </div>
    );
  }

  let resolvedMode: FxMode = state.activeSource;
  let computedHomeMinor: string | null = null;
  let computedRateDisplay: string | null = null;
  let fieldError: string | null = null;

  const fMajor =
    amountForeignMinor !== null
      ? new Decimal(amountForeignMinor).div(new Decimal(10).pow(fScale))
      : null;

  if (state.activeSource === "home_paid" && state.homePaidRaw.trim()) {
    try {
      const hMinor = parseMajorInputToMinor(state.homePaidRaw.trim(), hCode, {
        strictAmbiguity: true,
        locale: "vi-VN",
      });
      computedHomeMinor = hMinor;
      if (fMajor && fMajor.gt(0)) {
        const hMajor = new Decimal(hMinor).div(new Decimal(10).pow(hScale));
        const derivedRate = hMajor.div(fMajor);
        computedRateDisplay = formatDisplayRate(
          derivedRate.toFixed(12),
          6,
          "vi-VN"
        );
      }
    } catch {
      fieldError = isEn
        ? `Invalid ${hCode} card/paid amount.`
        : `Số tiền thực trả bằng ${hCode} chưa hợp lệ.`;
    }
  } else if (
    state.activeSource === "manual_rate" &&
    state.manualRateRaw.trim()
  ) {
    try {
      const normalizedRate = state.manualRateRaw.trim().replace(",", ".");
      const dRate = validateRateString(normalizedRate);
      computedRateDisplay = formatDisplayRate(dRate.toFixed(), 6, "vi-VN");
      if (fMajor && fMajor.gt(0)) {
        const hMajor = fMajor.mul(dRate);
        const hMinor = hMajor
          .mul(new Decimal(10).pow(hScale))
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
        computedHomeMinor = hMinor.toFixed(0);
      }
    } catch {
      fieldError = isEn
        ? "Invalid manual FX rate (e.g. 3800 or 3560,5)."
        : "Tỉ giá nhập tay chưa hợp lệ (vd: 3800 hoặc 3560,5).";
    }
  } else {
    resolvedMode = "api_quote";
    if (quote?.rate) {
      computedRateDisplay = formatDisplayRate(quote.rate, 6, "vi-VN");
      if (fMajor && fMajor.gt(0)) {
        const hMajor = fMajor.mul(new Decimal(quote.rate));
        const hMinor = hMajor
          .mul(new Decimal(10).pow(hScale))
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
        computedHomeMinor = hMinor.toFixed(0);
      }
    }
  }

  const derivedHomePlaceholder =
    state.activeSource !== "home_paid" && computedHomeMinor
      ? formatMinorAmount(computedHomeMinor, hCode, "vi-VN")
      : isEn
        ? "Auto-calculated from FX rate"
        : "Tự tính theo tỉ giá";

  const derivedRatePlaceholder =
    state.activeSource !== "manual_rate" && computedRateDisplay
      ? `1 ${fCode} = ${computedRateDisplay} ${hCode}`
      : isEn
        ? "e.g. 3800"
        : "Ví dụ: 3800";

  const editorBody = (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {resolvedMode === "api_quote" && quote && (
            <Badge className="bg-info text-info-foreground">
              {isEn
                ? `Reference · Frankfurter · ${quote.observed_date}`
                : `Tham khảo · Frankfurter · dữ liệu ${quote.observed_date}`}
            </Badge>
          )}
          {resolvedMode === "home_paid" && hasUserOverride && (
            <Badge className="bg-secondary text-secondary-foreground">
              {isEn ? "Derived from actual charge" : "Suy ra từ tiền thực trả"}
            </Badge>
          )}
          {resolvedMode === "manual_rate" && hasUserOverride && (
            <Badge className="bg-secondary text-secondary-foreground">
              {isEn ? "Manual FX rate" : "Tỉ giá nhập tay"}
            </Badge>
          )}
        </div>

        {hasUserOverride && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() =>
              onStateChange({
                activeSource: "api_quote",
                homePaidRaw: "",
                manualRateRaw: "",
                acceptStale: state.acceptStale,
              })
            }
            className="min-h-10 gap-1.5 rounded-full px-3 text-xs font-semibold text-primary"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span>{isEn ? "Use reference rate" : "Dùng tỉ giá mặc định"}</span>
          </Button>
        )}
      </div>

      {/* Row 1: Home Paid Override */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="fx-home-paid" className="text-sm font-medium">
            {isEn
              ? `Charged in ${hCode} (optional)`
              : `Đã trả bằng ${hCode} (tùy chọn)`}
          </Label>
          {state.activeSource !== "home_paid" && computedHomeMinor && (
            <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">
              {isEn ? "Auto" : "Tự tính"}
            </span>
          )}
        </div>
        <Input
          id="fx-home-paid"
          type="text"
          inputMode={hScale === 0 ? "numeric" : "decimal"}
          disabled={disabled}
          value={state.homePaidRaw}
          placeholder={derivedHomePlaceholder}
          onChange={(e) => {
            const val = e.target.value;
            onStateChange({
              activeSource: val.trim() ? "home_paid" : "api_quote",
              homePaidRaw: val,
              manualRateRaw: "",
              acceptStale: state.acceptStale,
            });
          }}
          className="money-tabular"
        />
      </div>

      {/* Row 2: Manual Rate Override */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="fx-manual-rate" className="text-sm font-medium">
            {isEn
              ? `FX rate · 1 ${fCode} = … ${hCode} (optional)`
              : `Tỉ giá · 1 ${fCode} = … ${hCode} (tùy chọn)`}
          </Label>
          {state.activeSource !== "manual_rate" && computedRateDisplay && (
            <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">
              {resolvedMode === "api_quote"
                ? isEn
                  ? "Reference"
                  : "Tham khảo"
                : isEn
                  ? "Auto"
                  : "Tự tính"}
            </span>
          )}
        </div>
        <Input
          id="fx-manual-rate"
          type="text"
          inputMode="decimal"
          disabled={disabled}
          value={state.manualRateRaw}
          placeholder={derivedRatePlaceholder}
          onChange={(e) => {
            const val = e.target.value;
            onStateChange({
              activeSource: val.trim() ? "manual_rate" : "api_quote",
              homePaidRaw: "",
              manualRateRaw: val,
              acceptStale: state.acceptStale,
            });
          }}
          className="money-tabular"
        />
      </div>

      {fieldError && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {fieldError}
        </p>
      )}

      {resolvedMode === "api_quote" && quoteError && (
        <Alert className="rounded-2xl border-warning-foreground/30 bg-warning text-warning-foreground">
          <AlertTriangle className="size-4" />
          <AlertTitle>
            {isEn
              ? `Automatic FX unavailable (${fCode}/${hCode})`
              : `Chưa có tỉ giá tự động (${fCode}/${hCode})`}
          </AlertTitle>
          <AlertDescription className="mt-1 flex flex-col gap-2">
            <span>
              {isEn
                ? "Enter a manual rate or exact home charge above to save right away."
                : "Nhập tay tỉ giá hoặc tiền thực trả ở trên để lưu ngay."}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetryQuote}
              className="w-fit rounded-full bg-card text-foreground"
            >
              <Sparkles className="mr-1.5 size-4" aria-hidden="true" />
              {isEn ? "Retry FX quote" : "Thử lại tỉ giá"}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {resolvedMode === "api_quote" && quote?.stale_confirmation_required && (
        <div className="flex items-start gap-3 rounded-2xl border border-warning-foreground/30 bg-warning p-3 text-sm text-warning-foreground">
          <Checkbox
            id="fx-accept-stale"
            checked={state.acceptStale}
            onCheckedChange={(c) =>
              onStateChange({ ...state, acceptStale: Boolean(c) })
            }
          />
          <Label
            htmlFor="fx-accept-stale"
            className="cursor-pointer leading-snug font-medium"
          >
            {isEn
              ? `Quote from ${quote.observed_date} is older than 72 hours. Use this rate.`
              : `Tỉ giá ngày ${quote.observed_date} cũ hơn 72 giờ. Tôi đồng ý dùng tỉ giá này.`}
          </Label>
        </div>
      )}
    </div>
  );

  if (!collapsible) {
    return (
      <section
        aria-label={isEn ? "Currency conversion" : "Quy đổi tiền tệ"}
        className="liquid-card flex flex-col gap-4 rounded-2xl p-4"
      >
        <div
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary/60 px-3.5 py-2.5 text-sm"
        >
          <span className="font-medium text-foreground">
            {isEn ? "Converted amount" : "Quy đổi dự kiến"}
          </span>
          {computedHomeMinor ? (
            <div className="flex flex-col items-end">
              <MoneyDisplay minor={computedHomeMinor} currencyCode={hCode} />
              {computedRateDisplay && (
                <span className="font-code text-xs font-medium text-foreground/85">
                  1 {fCode} = {computedRateDisplay} {hCode}
                </span>
              )}
            </div>
          ) : quoteLoading ? (
            <span className="text-muted-foreground">
              {isEn ? "Fetching FX rate…" : "Đang lấy tỉ giá…"}
            </span>
          ) : (
            <span className="text-muted-foreground">
              {isEn ? "Enter an amount to preview" : "Nhập số tiền để xem"}
            </span>
          )}
        </div>
        {editorBody}
      </section>
    );
  }

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setUserExpanded}
      className="liquid-card rounded-2xl"
    >
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="group min-h-13 w-full justify-between gap-3 rounded-2xl px-4 py-3 text-left hover:bg-secondary/45 active:scale-100"
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="liquid-pill flex size-8 shrink-0 items-center justify-center rounded-full text-primary">
              <ArrowLeftRight className="size-4" aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-sm font-semibold text-foreground">
                {computedHomeMinor ? (
                  <>
                    ≈{" "}
                    <MoneyDisplay
                      minor={computedHomeMinor}
                      currencyCode={hCode}
                      variant="inline"
                    />
                  </>
                ) : quoteLoading ? (
                  isEn ? (
                    "Fetching reference FX rate…"
                  ) : (
                    "Đang lấy tỉ giá tham khảo…"
                  )
                ) : isEn ? (
                  `Convert ${fCode} → ${hCode}`
                ) : (
                  `Quy đổi ${fCode} → ${hCode}`
                )}
              </span>
              {computedRateDisplay && (
                <span className="font-code truncate text-xs sm:text-sm font-medium text-foreground/85">
                  1 {fCode} = {computedRateDisplay} {hCode}
                  {resolvedMode === "api_quote" && quote
                    ? " · Frankfurter"
                    : ""}
                </span>
              )}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-secondary/80 px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
            <span>{isEn ? "Adjust" : "Tùy chỉnh"}</span>
            <ChevronDown
              className="size-3.5 transition-transform duration-200 group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </span>
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="collapsible-content overflow-hidden">
        <div className="border-t border-hairline px-4 py-4">{editorBody}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}
