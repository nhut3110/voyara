"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CurrencyCombobox } from "@/components/shared/currency-combobox";
import { MoneyInput } from "@/components/shared/money-input";
import { MoneyDisplay } from "@/components/shared/money-display";
import { apiFetch, createClientIdempotencyKey } from "@/lib/api-client";
import { cn } from "@/lib/utils";

function addDaysIso(startIso: string, daysInclusive: number): string {
  const [y = 2026, m = 1, d = 1] = startIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Math.max(0, daysInclusive - 1)));
  return dt.toISOString().slice(0, 10);
}

export function CreateSpaceWizardClient({
  ownedCount,
  ownedLimit,
}: {
  ownedCount: number;
  ownedLimit: number;
}) {
  const router = useRouter();
  const todayIso = React.useMemo(
    () => new Date().toISOString().slice(0, 10),
    []
  );

  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [startDate, setStartDate] = React.useState(todayIso);
  const [endDate, setEndDate] = React.useState(() => addDaysIso(todayIso, 5));
  const [countryCode, setCountryCode] = React.useState("CN");
  const [cityLabel, setCityLabel] = React.useState("");
  const [timezone, setTimezone] = React.useState(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Ho_Chi_Minh"
  );

  const [homeCurrency, setHomeCurrency] = React.useState("VND");
  const [tripCurrency, setTripCurrency] = React.useState("CNY");
  const [budgetRaw, setBudgetRaw] = React.useState("");
  const [budgetMinor, setBudgetMinor] = React.useState<string | null>(null);

  const [submitting, setSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const step1Valid =
    name.trim().length >= 2 &&
    /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(endDate) &&
    endDate >= startDate;

  const handleQuickRange = (days: number) => {
    setEndDate(addDaysIso(startDate, days));
  };

  const handleSubmitCreate = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const tripList = Array.from(
        new Set([tripCurrency.toUpperCase(), homeCurrency.toUpperCase()])
      );
      const created = await apiFetch<{ space: { id: string } }>(
        "/api/v1/spaces",
        {
          method: "POST",
          idempotencyKey: createClientIdempotencyKey(),
          body: {
            name: name.trim(),
            description: description.trim() || null,
            start_date: startDate,
            end_date: endDate,
            timezone,
            home_currency_code: homeCurrency.toUpperCase(),
            trip_currency_codes: tripList,
            default_currency_code: tripCurrency.toUpperCase(),
            budget_home_minor: budgetMinor,
            destinations: cityLabel.trim()
              ? [
                  {
                    country_code: (countryCode.trim() || "VN")
                      .slice(0, 2)
                      .toUpperCase(),
                    city_label: cityLabel.trim(),
                  },
                ]
              : [],
          },
        }
      );
      toast.success("Đã tạo chuyến đi mới!");
      router.push(`/s/${encodeURIComponent(created.space.id)}/overview`);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Không thể tạo chuyến đi lúc này."
      );
      setSubmitting(false);
    }
  };

  const steps = [
    { num: 1 as const, title: "Hành trình" },
    { num: 2 as const, title: "Tiền tệ & ngân sách" },
    { num: 3 as const, title: "Kiểm tra & tạo" },
  ];

  return (
    <div className="flex flex-col gap-6">
      {ownedCount >= ownedLimit && (
        <Alert className="border-warning-foreground/30 bg-warning text-warning-foreground">
          <AlertTriangle className="size-4" />
          <AlertTitle>Bạn đã sở hữu {ownedCount}/{ownedLimit} chuyến đi chưa xóa</AlertTitle>
          <AlertDescription>
            Máy chủ sẽ từ chối tạo thêm chuyến đi mới cho tới khi bạn xóa mềm hoặc chuyển quyền sở hữu một chuyến đi cũ (kể cả chuyến đi đang lưu trữ).
          </AlertDescription>
        </Alert>
      )}

      {/* Accessible Step Indicator */}
      <ol
        aria-label="Các bước thiết lập chuyến đi"
        className="grid grid-cols-3 gap-2"
      >
        {steps.map((s) => {
          const active = step === s.num;
          const done = step > s.num;
          return (
            <li
              key={s.num}
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium sm:text-sm",
                active
                  ? "border-primary bg-secondary text-primary font-semibold"
                  : done
                    ? "border-border bg-card text-foreground"
                    : "border-border bg-muted/50 text-muted-foreground"
              )}
            >
              <span
                className={cn(
                  "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  active
                    ? "bg-primary text-primary-foreground"
                    : done
                      ? "bg-success text-success-foreground"
                      : "bg-muted text-muted-foreground"
                )}
              >
                {done ? <Check className="size-3.5" /> : s.num}
              </span>
              <span className="truncate">{s.title}</span>
            </li>
          );
        })}
      </ol>

      <Card className="border-border bg-card shadow-none">
        <CardContent className="flex flex-col gap-5 p-6">
          {step === 1 && (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="space-name">Tên chuyến đi *</Label>
                <Input
                  id="space-name"
                  value={name}
                  maxLength={120}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ví dụ: Thành Đô · Mùa đông 2026"
                  className="min-h-11 text-base"
                />
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="space-desc">Mô tả ngắn (tùy chọn)</Label>
                <Input
                  id="space-desc"
                  value={description}
                  maxLength={240}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ví dụ: Đi tự túc 4 người bạn"
                  className="min-h-11 text-base"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="space-start">Ngày bắt đầu *</Label>
                  <Input
                    id="space-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="min-h-11 text-base"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="space-end">Ngày kết thúc (bao gồm) *</Label>
                  <Input
                    id="space-end"
                    type="date"
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="min-h-11 text-base"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  Chọn nhanh độ dài:
                </span>
                {[3, 5, 7, 14].map((d) => (
                  <Button
                    key={d}
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleQuickRange(d)}
                    className="min-h-11 px-3"
                  >
                    {d} ngày
                  </Button>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="space-country">Mã quốc gia (ISO)</Label>
                  <Input
                    id="space-country"
                    maxLength={2}
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                    placeholder="CN, JP, TH..."
                    className="min-h-11 text-base uppercase"
                  />
                </div>
                <div className="flex flex-col gap-2 sm:col-span-2">
                  <Label htmlFor="space-city">Thành phố / điểm đến</Label>
                  <Input
                    id="space-city"
                    maxLength={80}
                    value={cityLabel}
                    onChange={(e) => setCityLabel(e.target.value)}
                    placeholder="Ví dụ: Thành Đô, Trùng Khánh"
                    className="min-h-11 text-base"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="space-tz">Múi giờ chuyến đi</Label>
                <Input
                  id="space-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="min-h-11 text-base"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="button"
                  disabled={!step1Valid}
                  onClick={() => setStep(2)}
                  className="min-h-11 gap-2 px-5"
                >
                  <span>Tiếp theo: Tiền tệ</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <CurrencyCombobox
                id="wizard-home-currency"
                label="Tiền tệ gốc (Home currency) — dùng để cộng tổng & tính ngân sách"
                value={homeCurrency}
                onChange={setHomeCurrency}
                quickCodes={["VND", "USD", "EUR", "SGD"]}
                helperText="Lưu ý: Tiền tệ gốc sẽ cố định sau khi phát sinh khoản chi đầu tiên."
              />

              <CurrencyCombobox
                id="wizard-trip-currency"
                label="Ngoại tệ chính tại điểm đến (Trip currency)"
                value={tripCurrency}
                onChange={setTripCurrency}
                quickCodes={["CNY", "JPY", "KRW", "THB", "TWD", "USD", "EUR", "VND"]}
                helperText={`Chiều tỉ giá hiển thị: 1 ${tripCurrency} = … ${homeCurrency}`}
              />

              <MoneyInput
                id="wizard-budget"
                label={`Ngân sách dự kiến bằng ${homeCurrency} (tùy chọn)`}
                currencyCode={homeCurrency}
                value={budgetRaw}
                onChange={(raw, minor) => {
                  setBudgetRaw(raw);
                  setBudgetMinor(minor);
                }}
                helperText="Bao gồm cả chi phí chuẩn bị và chi tiêu trong chuyến đi."
              />

              <div className="flex justify-between gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep(1)}
                  className="min-h-11 gap-1.5 border-input bg-card"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Quay lại</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => setStep(3)}
                  className="min-h-11 gap-1.5 px-5"
                >
                  <span>Kiểm tra thông tin</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <dl className="grid gap-3 rounded-xl border border-border bg-background p-4 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Tên chuyến đi</dt>
                  <dd className="font-semibold text-foreground text-right">{name}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Thời gian</dt>
                  <dd className="font-medium text-foreground">
                    {startDate} → {endDate}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Tiền tệ gốc</dt>
                  <dd className="font-semibold text-foreground">{homeCurrency}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Tiền tệ điểm đến</dt>
                  <dd className="font-semibold text-foreground">{tripCurrency}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Ngân sách dự kiến</dt>
                  <dd className="font-semibold text-foreground">
                    {budgetMinor ? (
                      <MoneyDisplay
                        minor={budgetMinor}
                        currencyCode={homeCurrency}
                      />
                    ) : (
                      "Không đặt giới hạn"
                    )}
                  </dd>
                </div>
              </dl>

              {submitError && (
                <Alert variant="destructive">
                  <AlertTriangle className="size-4" />
                  <AlertTitle>Chưa thể tạo chuyến đi</AlertTitle>
                  <AlertDescription>{submitError}</AlertDescription>
                </Alert>
              )}

              <div className="flex justify-between gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => setStep(2)}
                  className="min-h-11 gap-1.5 border-input bg-card"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Chỉnh lại</span>
                </Button>
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmitCreate()}
                  className="min-h-11 gap-2 px-6"
                >
                  {submitting && (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>Tạo chuyến đi</span>
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
