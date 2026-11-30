"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  MapPin,
  CalendarDays,
  Wallet,
  Plane,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { Reveal } from "@/components/motion/reveal";
import { apiFetch, createClientIdempotencyKey } from "@/lib/api-client";
import {
  COUNTRIES,
  CITIES,
  POPULAR_COUNTRIES,
  countryDefaults,
  localToday,
} from "@/lib/travel-options";
import { cn } from "@/lib/utils";

const countryOptions: PickerOption[] = COUNTRIES.map((c) => ({
  value: c.code,
  label: c.name,
  description: `${c.english} · ${c.currencies.join(" / ")}`,
  keywords: c.code,
}));
const steps = ["Hành trình", "Tiền tệ", "Sẵn sàng"];
function addDays(start: string, count: number) {
  const date = new Date(`${start}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return start;
  date.setUTCDate(date.getUTCDate() + count - 1);
  return date.toISOString().slice(0, 10);
}
function dateLabel(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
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
  const [step, setStep] = React.useState(1);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [startDate, setStartDate] = React.useState(localToday);
  const [endDate, setEndDate] = React.useState(() => addDays(localToday(), 5));
  const [countryCode, setCountryCode] = React.useState("CN");
  const [cityLabel, setCityLabel] = React.useState("");
  const [timezone, setTimezone] = React.useState("Asia/Shanghai");
  const [homeCurrency, setHomeCurrency] = React.useState("VND");
  const [tripCurrency, setTripCurrency] = React.useState("CNY");
  const [budgetRaw, setBudgetRaw] = React.useState("");
  const [budgetMinor, setBudgetMinor] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const heading = React.useRef<HTMLHeadingElement>(null);
  const requestRef = React.useRef<{ payload: string; key: string } | null>(
    null,
  );
  const initialStep = React.useRef(true);
  React.useEffect(() => {
    if (initialStep.current) {
      initialStep.current = false;
      return;
    }
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  const country = COUNTRIES.find((c) => c.code === countryCode);
  const days =
    Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86400000) + 1;
  const validDates = Boolean(
    startDate && endDate && Number.isFinite(days) && days > 0 && days <= 366,
  );
  const canContinue =
    name.trim().length >= 1 && name.trim().length <= 80 && validDates;
  const quotaFull = ownedCount >= ownedLimit;
  const changeCountry = (code: string) => {
    setCountryCode(code);
    setCityLabel("");
    const suggested = countryDefaults(code);
    if (suggested.timezone) setTimezone(suggested.timezone);
    if (suggested.currency) setTripCurrency(suggested.currency);
  };
  const create = async () => {
    if (submitting || quotaFull || !canContinue) return;
    if (budgetRaw.trim() && !budgetMinor) {
      setError("Kiểm tra lại số tiền ngân sách trước khi tạo.");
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
      destinations: [
        { country_code: countryCode, city_label: cityLabel.trim() || null },
      ],
    };
    const payload = JSON.stringify(body);
    if (requestRef.current?.payload !== payload)
      requestRef.current = { payload, key: createClientIdempotencyKey() };
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiFetch<{ space: { id: string } }>(
        "/api/v1/spaces",
        { method: "POST", idempotencyKey: requestRef.current.key, body },
      );
      toast.success("Chuyến đi của bạn đã sẵn sàng.");
      router.push(`/s/${encodeURIComponent(result.space.id)}/overview`);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Chưa tạo được chuyến đi. Bạn thử lại nhé.",
      );
      setSubmitting(false);
    }
  };
  return (
    <div className="space-y-6">
      <ol
        aria-label="Các bước thiết lập chuyến đi"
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
                "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors",
                step >= i + 1
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {step > i + 1 ? <Check className="size-4" /> : `0${i + 1}`}
            </span>
            <span
              className={cn(
                "text-xs font-medium sm:text-sm",
                step === i + 1 ? "text-foreground" : "text-muted-foreground",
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
        <Alert>
          <AlertCircle className="size-4" />
          <AlertTitle>Đã đủ {ownedLimit} chuyến đi</AlertTitle>
          <AlertDescription>
            Xóa mềm hoặc chuyển quyền một chuyến đi để tạo thêm.
          </AlertDescription>
        </Alert>
      )}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        <div className="border-b border-border px-5 py-5 sm:px-8 sm:py-6">
          <p className="mb-2 text-xs font-medium text-primary">
            BƯỚC {step} / 3
          </p>
          <h2
            ref={heading}
            tabIndex={-1}
            className="text-xl font-semibold tracking-tight outline-none sm:text-2xl"
          >
            {
              [
                "Chuyến này, mình đi đâu?",
                "Chi tiêu theo cách của bạn.",
                "Một hành trình mới bắt đầu.",
              ][step - 1]
            }
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {
              [
                "Đặt tên và chọn điểm đến. Phần còn lại đã có gợi ý.",
                "Chọn tiền ở nhà và tiền dùng khi đi. Bạn có thể chỉnh lại sau.",
                "Xem lại một chút, rồi lên đường thôi.",
              ][step - 1]
            }
          </p>
        </div>
        <Reveal key={step} className="space-y-6 p-5 sm:p-8">
          {step === 1 && (
            <>
              <div data-reveal className="space-y-2">
                <Label htmlFor="space-name">Tên chuyến đi</Label>
                <Input
                  id="space-name"
                  maxLength={80}
                  autoComplete="off"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Một tuần ở Trùng Khánh"
                  className="min-h-12 text-base"
                />
              </div>
              <div data-reveal className="grid min-w-0 gap-5 sm:grid-cols-2">
                <SearchPicker
                  id="space-country"
                  label="Quốc gia"
                  value={countryCode}
                  options={countryOptions}
                  onChange={changeCountry}
                  searchPlaceholder="Tìm quốc gia…"
                  suggestions={POPULAR_COUNTRIES}
                />
                <SearchPicker
                  id="space-city"
                  label="Thành phố · tùy chọn"
                  value={cityLabel}
                  options={(CITIES[countryCode] || []).map((c) => ({
                    value: c,
                    label: c,
                  }))}
                  onChange={setCityLabel}
                  placeholder="Chọn hoặc nhập tên"
                  searchPlaceholder="Tìm hoặc nhập thành phố…"
                  allowCustom
                />
              </div>
              <div data-reveal className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Label>Thời gian chuyến đi</Label>
                  {validDates && (
                    <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
                      {days} ngày
                    </span>
                  )}
                </div>
                <div className="grid min-w-0 grid-cols-2 gap-3">
                  <div className="min-w-0 space-y-2">
                    <Label
                      htmlFor="space-start"
                      className="text-xs text-muted-foreground"
                    >
                      Từ ngày
                    </Label>
                    <Input
                      id="space-start"
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        if (e.target.value > endDate)
                          setEndDate(e.target.value);
                      }}
                      className="min-h-12 w-full min-w-0 text-base"
                    />
                  </div>
                  <div className="min-w-0 space-y-2">
                    <Label
                      htmlFor="space-end"
                      className="text-xs text-muted-foreground"
                    >
                      Đến ngày
                    </Label>
                    <Input
                      id="space-end"
                      type="date"
                      min={startDate}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="min-h-12 w-full min-w-0 text-base"
                    />
                  </div>
                </div>
                <div
                  className="grid grid-cols-4 gap-1"
                  role="group"
                  aria-label="Độ dài chuyến đi"
                >
                  {[3, 5, 7, 14].map((d) => (
                    <Button
                      key={d}
                      type="button"
                      size="sm"
                      variant={days === d ? "secondary" : "ghost"}
                      aria-pressed={days === d}
                      onClick={() => setEndDate(addDays(startDate, d))}
                      className="min-h-11 rounded-full px-1"
                    >
                      {d} ngày
                    </Button>
                  ))}
                </div>
                {startDate && endDate && !validDates && (
                  <p role="alert" className="text-sm text-destructive">
                    Chọn ngày kết thúc sau ngày bắt đầu, tối đa 366 ngày.
                  </p>
                )}
              </div>
              <div data-reveal>
                <OptionalFields title="Thêm mô tả & múi giờ">
                  <TimezonePicker
                    id="space-timezone"
                    value={timezone}
                    onChange={setTimezone}
                    preferred={country?.timezones}
                    date={startDate}
                  />
                  <p className="text-xs text-muted-foreground">
                    Đã gợi ý theo quốc gia. Múi giờ dùng để nhóm khoản chi theo
                    ngày.
                  </p>
                  <div className="space-y-2">
                    <Label htmlFor="space-description">Mô tả ngắn</Label>
                    <Input
                      id="space-description"
                      maxLength={240}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Đi cùng ai, dự định gì?"
                      className="min-h-12 text-base"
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
                className="rounded-xl bg-secondary px-4 py-3 text-sm text-secondary-foreground"
              >
                <MapPin className="mr-2 inline size-4" />
                {cityLabel ? `${cityLabel}, ` : ""}
                {country?.name}
              </div>
              <div data-reveal>
                <CurrencyCombobox
                  id="wizard-home-currency"
                  label="Tiền tệ ở nhà"
                  value={homeCurrency}
                  onChange={(code) => {
                    if (code !== homeCurrency) {
                      setHomeCurrency(code);
                      setBudgetRaw("");
                      setBudgetMinor(null);
                    }
                  }}
                  quickCodes={["VND", "USD", "EUR"]}
                  helperText="Dùng để xem tổng chi và ngân sách."
                />
              </div>
              <div data-reveal>
                <CurrencyCombobox
                  id="wizard-trip-currency"
                  label="Tiền tệ khi đi"
                  value={tripCurrency}
                  onChange={setTripCurrency}
                  quickCodes={Array.from(
                    new Set([...(country?.currencies || []), "USD", "EUR"]),
                  )}
                  helperText="Đã gợi ý theo điểm đến của bạn."
                />
              </div>
              <div data-reveal className="border-t border-border pt-6">
                <MoneyInput
                  id="wizard-budget"
                  label="Ngân sách · tùy chọn"
                  currencyCode={homeCurrency}
                  value={budgetRaw}
                  onChange={(raw, minor) => {
                    setBudgetRaw(raw);
                    setBudgetMinor(minor);
                  }}
                  placeholder="Bạn dự định chi bao nhiêu?"
                />
              </div>
            </>
          )}
          {step === 3 && (
            <div
              data-reveal
              className="overflow-hidden rounded-xl border border-border"
            >
              <div className="flex items-center gap-4 bg-secondary p-5">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-card text-primary">
                  <Plane className="size-6" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-primary">
                    CHUYẾN ĐI CỦA BẠN
                  </p>
                  <h3 className="mt-1 break-words text-xl font-semibold">
                    {name}
                  </h3>
                </div>
              </div>
              <dl className="space-y-5 p-5">
                <div className="flex gap-3">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div>
                    <dt className="text-xs text-muted-foreground">Điểm đến</dt>
                    <dd className="mt-1 text-sm font-medium">
                      {cityLabel ? `${cityLabel}, ` : ""}
                      {country?.name}
                    </dd>
                  </div>
                </div>
                <div className="flex gap-3">
                  <CalendarDays className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      {days} ngày · {timezone.replaceAll("_", " ")}
                    </dt>
                    <dd className="mt-1 text-sm font-medium">
                      {dateLabel(startDate)} — {dateLabel(endDate)}
                    </dd>
                  </div>
                </div>
                <div className="flex gap-3">
                  <Wallet className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      Ở nhà / Khi đi
                    </dt>
                    <dd className="mt-1 text-sm font-semibold">
                      {homeCurrency} / {tripCurrency}
                    </dd>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-border pt-4">
                  <dt className="text-sm text-muted-foreground">Ngân sách</dt>
                  <dd className="text-base font-semibold">
                    {budgetMinor ? (
                      <MoneyDisplay
                        minor={budgetMinor}
                        currencyCode={homeCurrency}
                      />
                    ) : (
                      "Thoải mái, chưa đặt"
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertTitle>Chưa thể tạo chuyến đi</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-border pt-5">
            <Button
              type="button"
              variant="ghost"
              disabled={submitting}
              onClick={() =>
                step > 1 ? setStep(step - 1) : router.push("/spaces")
              }
              className="min-h-12 gap-2 px-3"
            >
              <ArrowLeft className="size-4" />
              {step === 1 ? "Để sau" : "Quay lại"}
            </Button>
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
              className="min-h-12 gap-2 px-5 sm:px-6"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              {submitting
                ? "Đang chuẩn bị…"
                : step === 3
                  ? "Tạo chuyến đi"
                  : "Tiếp tục"}
              {!submitting &&
                (step === 3 ? (
                  <Check className="size-4" />
                ) : (
                  <ArrowRight className="size-4" />
                ))}
            </Button>
          </div>
        </Reveal>
      </div>
    </div>
  );
}
