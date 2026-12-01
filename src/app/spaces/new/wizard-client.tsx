"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Loader2,
  MapPin,
  Plane,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/shared/required-mark";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CurrencyCombobox } from "@/components/shared/currency-combobox";
import { TimezonePicker } from "@/components/shared/timezone-picker";
import {
  SearchPicker,
  type PickerOption,
} from "@/components/shared/search-picker";
import { OptionalFields } from "@/components/shared/optional-fields";
import { MoneyInput } from "@/components/shared/money-input";
import { MoneyDisplay } from "@/components/shared/money-display";
import { useAppLocale } from "@/i18n/client";
import { apiFetch, createClientIdempotencyKey } from "@/lib/api-client";
import {
  COUNTRIES,
  POPULAR_COUNTRIES,
  countryDefaults,
  localToday,
} from "@/lib/travel-options";
import { TripDateRange } from "@/components/shared/trip-date-range";
import { TripCitiesPicker } from "@/components/shared/trip-cities-picker";
import { cn } from "@/lib/utils";

function addDays(start: string, count: number) {
  const date = new Date(`${start}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return start;
  date.setUTCDate(date.getUTCDate() + count - 1);
  return date.toISOString().slice(0, 10);
}

function dateLabel(value: string, isEn: boolean) {
  return new Intl.DateTimeFormat(isEn ? "en-US" : "vi-VN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

export function CreateSpaceWizardClient({
  ownedCount,
  ownedLimit,
}: {
  ownedCount: number;
  ownedLimit: number;
}) {
  const router = useRouter();
  React.useEffect(() => { router.prefetch("/spaces"); }, [router]);
  const locale = useAppLocale();
  const isEn = locale === "en";

  const [step, setStep] = React.useState(1);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [startDate, setStartDate] = React.useState(localToday);
  const [endDate, setEndDate] = React.useState(() => addDays(localToday(), 5));
  const [countryCode, setCountryCode] = React.useState("CN");
  const [cities, setCities] = React.useState<string[]>([]);
  const cityLabel = cities.join(" → ");
  const [timezone, setTimezone] = React.useState("Asia/Shanghai");
  const [homeCurrency, setHomeCurrency] = React.useState("VND");
  const [tripCurrency, setTripCurrency] = React.useState("CNY");
  const [budgetRaw, setBudgetRaw] = React.useState("");
  const [budgetMinor, setBudgetMinor] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const heading = React.useRef<HTMLHeadingElement>(null);
  const requestRef = React.useRef<{ payload: string; key: string } | null>(
    null
  );
  const initialStep = React.useRef(true);

  const countryOptions: PickerOption[] = React.useMemo(
    () =>
      COUNTRIES.map((c) => ({
        value: c.code,
        label: isEn ? c.english : c.name,
        description: `${isEn ? c.name : c.english} · ${c.currencies.join(" / ")}`,
        keywords: `${c.code} ${c.name} ${c.english}`,
      })),
    [isEn]
  );

  React.useEffect(() => {
    if (initialStep.current) {
      initialStep.current = false;
      return;
    }
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const country = COUNTRIES.find((c) => c.code === countryCode);
  const countryDisplay = isEn ? country?.english : country?.name;
  const days =
    Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86400000) + 1;
  const validDates = Boolean(
    startDate && endDate && Number.isFinite(days) && days > 0 && days <= 366
  );
  const canContinue =
    name.trim().length >= 1 && name.trim().length <= 80 && validDates;
  const quotaFull = ownedCount >= ownedLimit;

  const changeCountry = (code: string) => {
    setCountryCode(code);
    setCities([]);
    const suggested = countryDefaults(code);
    if (suggested.timezone) setTimezone(suggested.timezone);
    if (suggested.currency) setTripCurrency(suggested.currency);
  };

  const create = async () => {
    if (submitting || quotaFull || !canContinue) return;
    if (budgetRaw.trim() && !budgetMinor) {
      setError(
        isEn
          ? "Please review the budget amount before creating."
          : "Kiểm tra lại số tiền ngân sách trước khi tạo."
      );
      setStep(2);
      return;
    }
    const body = {
      name: name.trim(),
      description: description.trim() || null,
      start_date: startDate,
      end_date: endDate,
      timezone,
      home_currency_code: homeCurrency,
      trip_currency_codes: Array.from(new Set([tripCurrency, homeCurrency])),
      default_currency_code: tripCurrency,
      budget_home_minor: budgetMinor,
      destinations: cities.length ? cities.map(city => ({ country_code: countryCode, city_label: city })) : [{ country_code: countryCode, city_label: null }],
    };
    const payload = JSON.stringify(body);
    if (requestRef.current?.payload !== payload) {
      requestRef.current = { payload, key: createClientIdempotencyKey() };
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiFetch<{ space: { id: string } }>(
        "/api/v1/spaces",
        { method: "POST", idempotencyKey: requestRef.current.key, body }
      );
      toast.success(
        isEn ? "Your trip is ready!" : "Chuyến đi của bạn đã sẵn sàng."
      );
      router.push(`/s/${encodeURIComponent(result.space.id)}/overview`);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isEn
            ? "Unable to create trip. Please try again."
            : "Chưa tạo được chuyến đi. Bạn thử lại nhé."
      );
      setSubmitting(false);
    }
  };

  const steps = isEn
    ? ["Destination", "Currencies", "Review"]
    : ["Hành trình", "Tiền tệ", "Sẵn sàng"];

  const stepTitles = isEn
    ? ["Where are you heading?", "Currencies & budget", "Ready for takeoff"]
    : [
        "Chuyến này, mình đi đâu?",
        "Chi tiêu theo cách của bạn.",
        "Một hành trình mới bắt đầu.",
      ];


  return (
    <div className="space-y-5 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0">
      <ol
        aria-label={isEn ? "Setup steps" : "Các bước thiết lập chuyến đi"}
        className="flex items-center gap-2 sm:gap-4"
      >
        {steps.map((label, i) => (
          <li
            key={label}
            aria-current={step === i + 1 ? "step" : undefined}
            className="flex min-w-0 flex-1 items-center gap-2"
          >
            <span
              className={cn(
                "font-code flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors",
                step >= i + 1
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              )}
            >
              {step > i + 1 ? <Check className="size-4" /> : `0${i + 1}`}
            </span>
            <span
              className={cn(
                "truncate text-xs font-medium sm:text-sm",
                step === i + 1 ? "text-foreground" : "text-muted-foreground"
              )}
            >
              {label}
            </span>
            {i < 2 && (
              <span className="ml-auto hidden h-px flex-1 bg-border sm:block" />
            )}
          </li>
        ))}
      </ol>

      {quotaFull && (
        <Alert className="rounded-2xl">
          <AlertCircle className="size-4" />
          <AlertTitle>
            {isEn
              ? `Limit of ${ownedLimit} owned trips reached`
              : `Đã đủ ${ownedLimit} chuyến đi`}
          </AlertTitle>
          <AlertDescription>
            {isEn
              ? "Soft-delete or transfer an owned trip to create another."
              : "Xóa mềm hoặc chuyển quyền một chuyến đi để tạo thêm."}
          </AlertDescription>
        </Alert>
      )}

      <div className="space-y-6">
        <div className="pt-2">
          <h2
            ref={heading}
            tabIndex={-1}
            className="text-xl font-bold tracking-tight outline-none sm:text-2xl"
          >
            {stepTitles[step - 1]}
          </h2>

        </div>

        <div key={step} className="space-y-6">
          {step === 1 && (
            <>
              <div data-reveal className="space-y-2">
                <Label htmlFor="space-name">
                  {isEn ? "Trip name" : "Tên chuyến đi"}<RequiredMark />
                </Label>
                <Input
                  id="space-name"
                  required
                  maxLength={80}
                  autoComplete="off"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    isEn ? "e.g. Autumn in Kyoto" : "Một tuần ở Trùng Khánh"
                  }
                />
              </div>

              <div data-reveal className="min-w-0">
                <SearchPicker
                  id="space-country"
                  required
                  label={isEn ? "Country" : "Quốc gia"}
                  value={countryCode}
                  options={countryOptions}
                  onChange={changeCountry}
                  searchPlaceholder={
                    isEn ? "Search country…" : "Tìm quốc gia…"
                  }
                  suggestions={POPULAR_COUNTRIES}
                />
              </div>
              <div data-reveal>
                <TripCitiesPicker key={countryCode} country={countryCode} value={cities} onChange={setCities} isEn={isEn} />
              </div>

              <div data-reveal className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Label>{isEn ? "Dates" : "Thời gian chuyến đi"}<RequiredMark /></Label>
                  {validDates && (
                    <span className="font-code rounded-full bg-secondary px-3 py-0.5 text-xs font-semibold text-secondary-foreground">
                      {isEn ? `${days}d` : `${days} ngày`}
                    </span>
                  )}
                </div>

                <TripDateRange start={startDate} end={endDate} isEn={isEn} onChange={(start, end) => { setStartDate(start); setEndDate(end); }} />

                <div
                  className="grid grid-cols-4 gap-1.5"
                  role="group"
                  aria-label={isEn ? "Quick duration" : "Độ dài chuyến đi"}
                >
                  {[3, 5, 7, 14].map((d) => (
                    <Button
                      key={d}
                      type="button"
                      size="sm"
                      variant={days === d ? "default" : "secondary"}
                      aria-pressed={days === d}
                      onClick={() => setEndDate(addDays(startDate, d))}
                      className="rounded-lg px-1"
                    >
                      {isEn ? `${d} days` : `${d} ngày`}
                    </Button>
                  ))}
                </div>

                {startDate && endDate && !validDates && (
                  <p role="alert" className="text-sm text-destructive">
                    {isEn
                      ? "End date must be on or after start date (max 366 days)."
                      : "Chọn ngày kết thúc sau ngày bắt đầu, tối đa 366 ngày."}
                  </p>
                )}
              </div>

              <div data-reveal>
                <OptionalFields
                  title={
                    isEn ? "Timezone & short note" : "Thêm mô tả & múi giờ"
                  }
                  summary={timezone}
                >
                  <TimezonePicker
                    id="space-timezone"
                    required
                    value={timezone}
                    onChange={setTimezone}
                    preferred={country?.timezones}
                    date={startDate}
                  />
                  <div className="space-y-2">
                    <Label htmlFor="space-description">
                      {isEn ? "Short note" : "Mô tả ngắn"}
                    </Label>
                    <Input
                      id="space-description"
                      maxLength={240}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={
                        isEn
                          ? "Companions, goals, or itinerary highlights…"
                          : "Đi cùng ai, dự định gì?"
                      }
                    />
                  </div>
                </OptionalFields>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div
                data-reveal
                className="flex items-center gap-2 rounded-2xl bg-secondary/75 px-4 py-2.5 text-sm font-medium text-secondary-foreground"
              >
                <MapPin className="size-4 shrink-0 text-primary" />
                <span>
                  {cityLabel ? `${cityLabel}, ` : ""}
                  {countryDisplay}
                </span>
              </div>

              <div data-reveal>
                <CurrencyCombobox
                  id="wizard-home-currency"
                  required
                  label={isEn ? "Home currency" : "Tiền tệ ở nhà"}
                  value={homeCurrency}
                  onChange={(code) => {
                    if (code !== homeCurrency) {
                      setHomeCurrency(code);
                      setBudgetRaw("");
                      setBudgetMinor(null);
                    }
                  }}
                  quickCodes={["VND", "USD", "EUR"]}
                  helperText={
                    isEn
                      ? "Used for overall totals and budget tracking."
                      : "Dùng để xem tổng chi và ngân sách."
                  }
                />
              </div>

              <div data-reveal>
                <CurrencyCombobox
                  id="wizard-trip-currency"
                  required
                  label={
                    isEn ? "Local trip currency" : "Tiền tệ khi đi"
                  }
                  value={tripCurrency}
                  onChange={setTripCurrency}
                  quickCodes={Array.from(
                    new Set([...(country?.currencies || []), "USD", "EUR"])
                  )}
                  helperText={
                    isEn
                      ? "Suggested automatically from your destination."
                      : "Đã gợi ý theo điểm đến của bạn."
                  }
                />
              </div>

              <div data-reveal className="border-t border-hairline pt-5">
                <MoneyInput
                  id="wizard-budget"
                  label={isEn ? "Trip budget" : "Ngân sách"}
                  currencyCode={homeCurrency}
                  validateEmptyOnBlur={false}
                  value={budgetRaw}
                  onChange={(raw, minor) => {
                    setBudgetRaw(raw);
                    setBudgetMinor(minor);
                  }}
                  placeholder={
                    isEn
                      ? "How much do you plan to spend?"
                      : "Bạn dự định chi bao nhiêu?"
                  }
                />
              </div>
            </>
          )}

          {step === 3 && (
            <div
              data-reveal
              className="overflow-hidden rounded-2xl border border-hairline bg-card/70"
            >
              <div className="flex items-center gap-4 bg-secondary/75 p-5">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-primary shadow-sm">
                  <Plane className="size-6" />
                </div>
                <div className="min-w-0">
                  <p className="font-code text-xs font-semibold tracking-wider text-primary uppercase">
                    {isEn ? "YOUR TRIP PASS" : "CHUYẾN ĐI CỦA BẠN"}
                  </p>
                  <h3 className="mt-0.5 text-xl font-bold break-words">
                    {name}
                  </h3>
                </div>
              </div>

              <dl className="space-y-4 p-5">
                <div className="flex gap-3">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      {isEn ? "Destination" : "Điểm đến"}
                    </dt>
                    <dd className="mt-0.5 text-sm font-medium">
                      {cityLabel ? `${cityLabel}, ` : ""}
                      {countryDisplay}
                    </dd>
                  </div>
                </div>

                <div className="flex gap-3">
                  <CalendarDays className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      {isEn ? `${days} days` : `${days} ngày`} ·{" "}
                      {timezone.replaceAll("_", " ")}
                    </dt>
                    <dd className="mt-0.5 text-sm font-medium">
                      {dateLabel(startDate, isEn)} — {dateLabel(endDate, isEn)}
                    </dd>
                  </div>
                </div>

                <div className="flex gap-3">
                  <Wallet className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      {isEn ? "Home / Local currency" : "Ở nhà / Khi đi"}
                    </dt>
                    <dd className="font-code mt-0.5 text-sm font-semibold">
                      {homeCurrency} / {tripCurrency}
                    </dd>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-border pt-4">
                  <dt className="text-sm text-muted-foreground">
                    {isEn ? "Budget" : "Ngân sách"}
                  </dt>
                  <dd className="text-base font-semibold">
                    {budgetMinor ? (
                      <MoneyDisplay
                        minor={budgetMinor}
                        currencyCode={homeCurrency}
                      />
                    ) : isEn ? (
                      "Open budget"
                    ) : (
                      "Chưa đặt giới hạn"
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {error && (
            <Alert variant="destructive" className="rounded-2xl">
              <AlertCircle className="size-4" />
              <AlertTitle>
                {isEn ? "Unable to create trip" : "Chưa thể tạo chuyến đi"}
              </AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

        </div>
      </div>
          <div data-trip-actions className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-border bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:static md:bg-transparent md:px-0 md:pt-5 md:pb-0">
            {step === 1 ? (
              <Button asChild variant="ghost" className="min-h-12 gap-2 rounded-xl px-4">
                <Link href="/spaces" prefetch={true} aria-disabled={submitting || undefined} onClick={event => { if (submitting) event.preventDefault(); }}>
                  <ArrowLeft className="size-4" />{isEn ? "Cancel" : "Để sau"}
                </Link>
              </Button>
            ) : (
              <Button type="button" variant="ghost" disabled={submitting} onClick={() => setStep(step - 1)} className="min-h-12 gap-2 rounded-xl px-4">
                <ArrowLeft className="size-4" />{isEn ? "Back" : "Quay lại"}
              </Button>
            )}

            <Button
              type="button"
              disabled={
                submitting ||
                quotaFull ||
                (step === 1 && !canContinue) ||
                (step === 2 && !!budgetRaw.trim() && !budgetMinor)
              }
              aria-busy={submitting}
              onClick={() =>
                step < 3 ? (setError(null), setStep(step + 1)) : void create()
              }
              className="min-h-12 gap-2 rounded-xl px-6 shadow-none"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              {submitting
                ? isEn
                  ? "Creating…"
                  : "Đang chuẩn bị…"
                : step === 3
                  ? isEn
                    ? "Create trip"
                    : "Tạo chuyến đi"
                  : isEn
                    ? "Continue"
                    : "Tiếp tục"}
              {!submitting &&
                (step === 3 ? (
                  <Check className="size-4" />
                ) : (
                  <ArrowRight className="size-4" />
                ))}
            </Button>
          </div>
    </div>
  );
}
