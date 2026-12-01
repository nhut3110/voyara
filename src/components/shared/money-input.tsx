"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getCurrencyByCode } from "@/lib/catalogs";
import { useAppLocale } from "@/i18n/client";
import { formatMinorAmount, parseMajorInputToMinor } from "@/lib/money";
import { cn } from "@/lib/utils";

interface MoneyInputProps {
  id: string;
  label: string;
  currencyCode: string;
  value: string;
  onChange: (nextRaw: string, resolvedMinorOrNull: string | null) => void;
  placeholder?: string;
  helperText?: string;
  errorMessage?: string | null;
  badgeText?: string | null;
  required?: boolean;
  /**
   * When false, leaving an untouched empty field does not flash a red error
   * until the user types an invalid value or attempts to submit the form.
   * Defaults to true for standalone field validation compatibility.
   */
  validateEmptyOnBlur?: boolean;
  hero?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  className?: string;
}

export function MoneyInput({
  id,
  label,
  currencyCode,
  value,
  onChange,
  placeholder,
  helperText,
  errorMessage,
  badgeText,
  required,
  validateEmptyOnBlur = true,
  hero = false,
  disabled,
  autoFocus,
  inputRef,
  className,
}: MoneyInputProps) {
  const locale = useAppLocale();
  const isEn = locale === "en";
  const [blurError, setBlurError] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState(false);

  const currency = getCurrencyByCode(currencyCode);
  const scale = currency?.minor_units ?? 2;

  const tryParseMinor = React.useCallback(
    (raw: string): { minor: string | null; error: string | null } => {
      const trimmed = raw.trim();
      if (!trimmed) {
        return {
          minor: null,
          error: required
            ? isEn
              ? "Please enter an amount greater than 0."
              : "Vui lòng nhập số tiền lớn hơn 0."
            : null,
        };
      }
      try {
        const minor = parseMajorInputToMinor(trimmed, currencyCode, {
          strictAmbiguity: true,
          locale: "vi-VN",
        });
        return { minor, error: null };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes("AMBIGUOUS")) {
          return {
            minor: null,
            error: isEn
              ? `"${trimmed}" is ambiguous between thousands and decimals. Use dots for thousands (e.g. 3.500) or a comma for decimals (e.g. 38,50).`
              : `Định dạng "${trimmed}" gây nhầm lẫn giữa phần nghìn và thập phân. Dùng dấu chấm tách nghìn (vd: 3.500) hoặc dấu phẩy thập phân (vd: 38,50).`,
          };
        }
        if (msg.includes("PRECISION")) {
          return {
            minor: null,
            error:
              scale === 0
                ? isEn
                  ? `${currencyCode} does not use decimal places.`
                  : `${currencyCode} không có chữ số thập phân.`
                : isEn
                  ? `${currencyCode} supports up to ${scale} decimal places.`
                  : `${currencyCode} tối đa ${scale} chữ số thập phân.`,
          };
        }
        return {
          minor: null,
          error: isEn
            ? "Invalid amount. Enter a positive number."
            : "Số tiền không hợp lệ. Chỉ nhập số dương hợp lệ.",
        };
      }
    },
    [currencyCode, isEn, required, scale]
  );

  const parsedPreview = React.useMemo(() => {
    if (!value.trim()) return null;
    try {
      const minor = parseMajorInputToMinor(value.trim(), currencyCode, {
        strictAmbiguity: true,
        locale: "vi-VN",
      });
      return formatMinorAmount(minor, currencyCode, "vi-VN");
    } catch {
      return null;
    }
  }, [value, currencyCode]);

  const effectiveError = errorMessage || blurError;
  const helperId = `${id}-helper`;
  const errorId = `${id}-error`;

  const examplePlaceholder =
    placeholder ??
    (hero
      ? scale === 0
        ? "0"
        : "0,00"
      : isEn
        ? scale === 0
          ? "e.g. 150.000"
          : "e.g. 800 or 38,50"
        : scale === 0
          ? "Ví dụ: 150.000"
          : "Ví dụ: 800 hoặc 38,50");

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-sm font-medium text-foreground">
          {label}
          {required && <span className="ml-1 text-destructive">*</span>}
        </Label>
        {badgeText && (
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">
            {badgeText}
          </span>
        )}
      </div>

      <div className="relative flex items-center">
        <Input
          ref={inputRef}
          id={id}
          type="text"
          inputMode={scale === 0 ? "numeric" : "decimal"}
          autoComplete="off"
          autoFocus={autoFocus}
          disabled={disabled}
          value={value}
          placeholder={examplePlaceholder}
          aria-invalid={Boolean(effectiveError)}
          aria-describedby={
            effectiveError
              ? errorId
              : helperText || parsedPreview
                ? helperId
                : undefined
          }
          onChange={(e) => {
            const next = e.target.value;
            setDirty(true);
            if (blurError) setBlurError(null);
            const res = tryParseMinor(next);
            onChange(next, res.minor);
          }}
          onBlur={() => {
            if (!value.trim() && !validateEmptyOnBlur && !dirty) {
              return;
            }
            if (!value.trim() && !validateEmptyOnBlur) {
              setBlurError(null);
              return;
            }
            const res = tryParseMinor(value);
            setBlurError(res.error);
          }}
          className={cn(
            "money-tabular pr-20 font-semibold",
            hero
              ? "h-16 rounded-2xl border-border/80 bg-background/70 px-4 text-3xl sm:text-4xl font-bold tracking-tight"
              : "h-12 text-base"
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            "font-code pointer-events-none absolute right-3.5 rounded-full bg-secondary px-2.5 py-1 font-semibold text-secondary-foreground",
            hero ? "text-sm" : "text-xs"
          )}
        >
          {currencyCode.toUpperCase()}
        </span>
      </div>

      {effectiveError ? (
        <p id={errorId} role="alert" className="text-sm font-medium text-destructive">
          {effectiveError}
        </p>
      ) : (
        (parsedPreview || helperText) && (
          <p id={helperId} className="text-sm text-muted-foreground">
            {parsedPreview ? (
              <>
                {isEn ? "Formatted: " : "Đọc là: "}
                <strong className="money-tabular font-semibold text-foreground">
                  {parsedPreview}
                </strong>
                {helperText ? ` · ${helperText}` : ""}
              </>
            ) : (
              helperText
            )}
          </p>
        )
      )}
    </div>
  );
}
