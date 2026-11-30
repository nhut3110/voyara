"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { RotateCcw, Sparkles, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { MoneyDisplay } from "@/components/shared/money-display";
import { getCurrencyByCode } from "@/lib/catalogs";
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
}: FxConversionFieldsProps) {
  const fCode = foreignCurrency.toUpperCase();
  const hCode = homeCurrency.toUpperCase();
  const isIdentity = fCode === hCode;

  const foreignEntry = getCurrencyByCode(fCode);
  const homeEntry = getCurrencyByCode(hCode);
  const fScale = foreignEntry?.minor_units ?? 2;
  const hScale = homeEntry?.minor_units ?? 0;

  // Identity mode: clean single-currency notice per docs/02 & docs/22
  if (isIdentity) {
    return (
      <div className="rounded-xl border border-border bg-secondary/50 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-medium text-secondary-foreground">
            <CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>Đã ghi trực tiếp bằng {hCode} · Tỉ giá cố định 1:1</span>
          </div>
          {amountForeignMinor && (
            <MoneyDisplay minor={amountForeignMinor} currencyCode={hCode} />
          )}
        </div>
      </div>
    );
  }

  // Compute live preview of derived value without mutating user-owned input fields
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
        computedRateDisplay = formatDisplayRate(derivedRate.toFixed(12), 6, "vi-VN");
      }
    } catch {
      fieldError = `Số tiền thực trả bằng ${hCode} chưa hợp lệ.`;
    }
  } else if (state.activeSource === "manual_rate" && state.manualRateRaw.trim()) {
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
      fieldError = "Tỉ giá nhập tay chưa hợp lệ (ví dụ hợp lệ: 3800 hoặc 3560.5).";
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

  const hasUserOverride =
    (state.activeSource === "home_paid" && state.homePaidRaw.trim() !== "") ||
    (state.activeSource === "manual_rate" && state.manualRateRaw.trim() !== "");

  const derivedHomePlaceholder =
    state.activeSource !== "home_paid" && computedHomeMinor
      ? formatMinorAmount(computedHomeMinor, hCode, "vi-VN")
      : `Bỏ trống để tự tính theo tỉ giá`;

  const derivedRatePlaceholder =
    state.activeSource !== "manual_rate" && computedRateDisplay
      ? `1 ${fCode} = ${computedRateDisplay} ${hCode}`
      : `Ví dụ: 3800`;

  return (
    <section
      aria-label="Quy đổi tiền tệ"
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Quy đổi sang {hCode}
          </h3>
          {resolvedMode === "api_quote" && quote && (
            <Badge className="bg-info text-info-foreground">
              Tham khảo · Frankfurter · dữ liệu {quote.observed_date}
            </Badge>
          )}
          {resolvedMode === "home_paid" && hasUserOverride && (
            <Badge className="bg-secondary text-secondary-foreground">
              Suy ra từ tiền thực trả
            </Badge>
          )}
          {resolvedMode === "manual_rate" && hasUserOverride && (
            <Badge className="bg-secondary text-secondary-foreground">
              Tỉ giá nhập tay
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
            className="min-h-11 gap-1.5 text-sm text-primary"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            <span>Dùng tỉ giá mặc định</span>
          </Button>
        )}
      </div>

      {/* Row 1: Đã trả bằng HOME (tùy chọn) */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="fx-home-paid" className="text-sm font-medium">
            Đã trả bằng {hCode} (tùy chọn)
          </Label>
          {state.activeSource !== "home_paid" && computedHomeMinor && (
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
              Tự tính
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
          className="money-tabular min-h-11 text-base"
        />
        <p className="text-xs text-muted-foreground">
          Nhập số tiền thực tế ngân hàng đã trừ (hệ thống tự suy ra tỉ giá).
        </p>
      </div>

      {/* Row 2: Tỉ giá · 1 FOREIGN = ... HOME (tùy chọn) */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="fx-manual-rate" className="text-sm font-medium">
            Tỉ giá · 1 {fCode} = … {hCode} (tùy chọn)
          </Label>
          {state.activeSource !== "manual_rate" && computedRateDisplay && (
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
              {resolvedMode === "api_quote" ? "Tham khảo" : "Tự tính"}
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
          className="money-tabular min-h-11 text-base"
        />
      </div>

      {/* Live summary readout */}
      <div
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/70 px-3.5 py-2.5 text-sm"
      >
        <span className="text-muted-foreground">Quy đổi dự kiến:</span>
        {computedHomeMinor ? (
          <div className="flex flex-col items-end">
            <MoneyDisplay minor={computedHomeMinor} currencyCode={hCode} />
            {computedRateDisplay && (
              <span className="money-tabular text-xs text-muted-foreground">
                1 {fCode} = {computedRateDisplay} {hCode}
              </span>
            )}
          </div>
        ) : quoteLoading ? (
          <span className="text-muted-foreground">
            Đang lấy tỉ giá tham khảo Frankfurter...
          </span>
        ) : (
          <span className="text-muted-foreground">
            Nhập số tiền ngoại tệ để xem giá trị quy đổi
          </span>
        )}
      </div>

      {fieldError && (
        <p role="alert" className="text-sm text-destructive">
          {fieldError}
        </p>
      )}

      {resolvedMode === "api_quote" && quoteError && (
        <Alert className="border-warning-foreground/30 bg-warning text-warning-foreground">
          <AlertTriangle className="size-4" />
          <AlertTitle>Chưa có tỉ giá tự động cho cặp {fCode}/{hCode}</AlertTitle>
          <AlertDescription className="mt-1 flex flex-col gap-2">
            <span>
              {quoteError} Bạn có thể nhập tay tỉ giá hoặc số tiền thực trả ở trên để lưu ngay.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetryQuote}
              className="min-h-11 w-fit bg-card text-foreground"
            >
              <Sparkles className="mr-1.5 size-4" aria-hidden="true" />
              Thử tải lại tỉ giá
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {resolvedMode === "api_quote" && quote?.stale_confirmation_required && (
        <div className="flex items-start gap-3 rounded-lg border border-warning-foreground/30 bg-warning p-3 text-sm text-warning-foreground">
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
            Dữ liệu tỉ giá ngày {quote.observed_date} cách ngày chi hơn 72 giờ (ví dụ cuối tuần/ngày lễ). Tôi đồng ý dùng tỉ giá tham khảo này.
          </Label>
        </div>
      )}
    </section>
  );
}
