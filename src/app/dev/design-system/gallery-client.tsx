"use client";

import * as React from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { AlertCircle, CheckCircle2, Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch, Checkbox } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { CategoryIcon } from "@/components/shared/category-icon";
import { MoneyDisplay } from "@/components/shared/money-display";
import { MoneyInput } from "@/components/shared/money-input";
import { CurrencyCombobox } from "@/components/shared/currency-combobox";
import {
  ExpenseStageFilter,
  type StageFilterValue,
} from "@/components/shared/expense-stage-filter";
import {
  FxConversionFields,
  type FxConversionState,
} from "@/components/shared/fx-conversion-fields";
import { ExpenseRow } from "@/components/shared/expense-row";
import { SpaceCard } from "@/components/shared/space-card";
import { MetricCard } from "@/components/shared/metric-card";
import { AiDraftCard } from "@/components/shared/ai-draft-card";

const SWATCHES = [
  { name: "Background / Foreground", cls: "bg-background text-foreground border border-border" },
  { name: "Card / Foreground", cls: "bg-card text-card-foreground border border-border" },
  { name: "Primary / Foreground", cls: "bg-primary text-primary-foreground" },
  { name: "Secondary / Foreground", cls: "bg-secondary text-secondary-foreground" },
  { name: "Muted / Muted Foreground", cls: "bg-muted text-muted-foreground" },
  { name: "Accent / Terracotta", cls: "bg-accent text-accent-foreground" },
  { name: "Success Surface / Text", cls: "bg-success text-success-foreground" },
  { name: "Warning Surface / Text", cls: "bg-warning text-warning-foreground" },
  { name: "Info Surface / Text", cls: "bg-info text-info-foreground" },
  { name: "Destructive", cls: "bg-destructive text-destructive-foreground" },
];

const SAMPLE_CHART_SERIES = [
  { label: "Ăn uống", value: 4200000, hex: "var(--chart-1)", pct: "38,2%" },
  { label: "Lưu trú", value: 3100000, hex: "var(--chart-2)", pct: "28,1%" },
  { label: "Di chuyển", value: 1950000, hex: "var(--chart-3)", pct: "17,7%" },
  { label: "Tham quan", value: 1100000, hex: "var(--chart-4)", pct: "10,0%" },
  { label: "Kết nối", value: 650000, hex: "var(--chart-5)", pct: "6,0%" },
];

export function DesignSystemGalleryClient() {
  const [moneyDemo, setMoneyDemo] = React.useState("800,00");
  const [moneyMinor, setMoneyMinor] = React.useState<string | null>("80000");
  const [currencyDemo, setCurrencyDemo] = React.useState("CNY");
  const [stageDemo, setStageDemo] = React.useState<StageFilterValue>("all");
  const [fxState, setFxState] = React.useState<FxConversionState>({
    activeSource: "home_paid",
    homePaidRaw: "3.040.000",
    manualRateRaw: "",
    acceptStale: false,
  });

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <VoyaraLogo href="/" size="md" subtitle="Design System v1.1.0 (Local Dev Only)" />
          <Badge variant="secondary">Production trả 404</Badge>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto flex max-w-[1440px] flex-col gap-12 px-4 py-10 sm:px-6 lg:px-8"
      >
        {/* 1. Semantic Palette */}
        <section className="flex flex-col gap-4">
          <h1 className="text-[2rem] leading-10 font-bold text-foreground">
            1. Semantic Color Tokens &amp; Contrast Pairs
          </h1>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {SWATCHES.map((s) => (
              <div
                key={s.name}
                className={`flex min-h-24 flex-col justify-between rounded-2xl p-4 ${s.cls}`}
              >
                <span className="text-sm font-semibold">{s.name}</span>
                <span className="text-xs opacity-90">AA Verified</span>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Typography & Extreme Money Readability */}
        <section className="flex flex-col gap-4">
          <h2 className="text-[1.375rem] leading-[1.875rem] font-semibold text-foreground">
            2. Be Vietnam Pro Typography &amp; Tabular Money
          </h2>
          <Card className="border-border bg-card shadow-none">
            <CardContent className="flex flex-col gap-4 p-6">
              <div>
                <span className="text-xs text-muted-foreground">amount-hero (tabular-nums, explicit ISO code, never truncated)</span>
                <div>
                  <MoneyDisplay
                    minor="987654321000"
                    currencyCode="VND"
                    variant="hero"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-6 border-t border-border pt-4">
                <MoneyDisplay minor="80000" currencyCode="CNY" variant="row" />
                <MoneyDisplay minor="15800" currencyCode="JPY" variant="row" />
                <MoneyDisplay minor="125500" currencyCode="KWD" variant="row" />
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 3. Primitives & Interactive States */}
        <section className="flex flex-col gap-4">
          <h2 className="text-[1.375rem] leading-[1.875rem] font-semibold text-foreground">
            3. shadcn/ui Primitives (44px+ Touch Targets &amp; States)
          </h2>
          <Card className="border-border bg-card shadow-none">
            <CardContent className="flex flex-col gap-6 p-6">
              <div className="flex flex-wrap items-center gap-3">
                <Button>Primary CTA</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="outline" className="border-input bg-card">
                  Outline
                </Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="destructive">Destructive</Button>
                <Button disabled>Disabled</Button>
                <Button disabled aria-busy="true" className="gap-2">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Đang lưu...</span>
                </Button>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="gal-normal">Trạng thái mặc định</Label>
                  <Input
                    id="gal-normal"
                    defaultValue="Chuyến đi Thành Đô — Cửu Trại Câu"
                    className="min-h-11 text-base"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="gal-err">Trạng thái lỗi inline</Label>
                  <Input
                    id="gal-err"
                    aria-invalid="true"
                    defaultValue="-500"
                    className="min-h-11 border-destructive text-base"
                  />
                  <span className="text-xs text-destructive">
                    Số tiền phải lớn hơn 0.
                  </span>
                </div>
                <div className="flex items-center gap-6 pt-6">
                  <div className="flex items-center gap-2">
                    <Switch id="gal-sw" defaultChecked />
                    <Label htmlFor="gal-sw">Chia sẻ Editor</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox id="gal-cb" defaultChecked />
                    <Label htmlFor="gal-cb">Xác nhận</Label>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <Alert className="bg-success text-success-foreground">
                  <CheckCircle2 className="size-4" />
                  <AlertTitle>Thành công</AlertTitle>
                  <AlertDescription>Đã lưu khoản chi vào sổ cái.</AlertDescription>
                </Alert>
                <Alert className="bg-warning text-warning-foreground">
                  <AlertCircle className="size-4" />
                  <AlertTitle>Cảnh báo tỉ giá cũ</AlertTitle>
                  <AlertDescription>Tỉ giá cách ngày chi hơn 72 giờ.</AlertDescription>
                </Alert>
                <Alert className="bg-info text-info-foreground">
                  <Info className="size-4" />
                  <AlertTitle>Thông tin</AlertTitle>
                  <AlertDescription>Đồng bộ một chiều sang Sheets.</AlertDescription>
                </Alert>
              </div>

              <div className="flex items-center gap-4">
                <Skeleton className="size-12 rounded-xl" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-4 w-32" />
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 4. Domain Components */}
        <section className="flex flex-col gap-4">
          <h2 className="text-[1.375rem] leading-[1.875rem] font-semibold text-foreground">
            4. Voyara Domain Components
          </h2>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="border-border bg-card shadow-none">
              <CardHeader>
                <CardTitle>MoneyInput, CurrencyCombobox &amp; FX Block</CardTitle>
                <CardDescription>
                  Thử sửa số tiền thực trả hoặc tỉ giá để kiểm chứng nguyên tắc một nguồn thật.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <MoneyInput
                  id="demo-money"
                  label="Số tiền ngoại tệ"
                  currencyCode={currencyDemo}
                  value={moneyDemo}
                  onChange={(raw, m) => {
                    setMoneyDemo(raw);
                    setMoneyMinor(m);
                  }}
                />
                <CurrencyCombobox
                  id="demo-currency"
                  label="Tiền tệ thanh toán"
                  value={currencyDemo}
                  quickCodes={["CNY", "VND", "JPY", "USD"]}
                  onChange={setCurrencyDemo}
                />
                <FxConversionFields
                  foreignCurrency={currencyDemo}
                  homeCurrency="VND"
                  amountForeignMinor={moneyMinor}
                  quote={{
                    quote_id: "demo-quote",
                    mode: "api_quote",
                    base_currency: currencyDemo,
                    quote_currency: "VND",
                    requested_date: "2026-11-30",
                    observed_date: "2026-11-28",
                    rate: "3550",
                    provider: "Frankfurter",
                  }}
                  quoteLoading={false}
                  quoteError={null}
                  onRetryQuote={() => undefined}
                  state={fxState}
                  onStateChange={setFxState}
                />
              </CardContent>
            </Card>

            <div className="flex flex-col gap-4">
              <ExpenseStageFilter value={stageDemo} onChange={setStageDemo} />

              <div className="flex flex-wrap gap-2">
                {[
                  "restaurants",
                  "cafes",
                  "flights",
                  "hotels",
                  "attractions",
                  "shopping",
                  "sim-data",
                  "pharmacy",
                ].map((slug) => (
                  <CategoryIcon key={slug} categorySlug={slug} size="md" />
                ))}
              </div>

              <MetricCard
                highlight
                label="Ngân sách còn lại"
                badge={<Badge>Đúng nhịp</Badge>}
                value={<MoneyDisplay minor="10320000" currencyCode="VND" />}
                sublabel="Định mức 1.720.000 VND/ngày cho 6 ngày còn lại"
              />

              <ExpenseRow
                expense={{
                  id: "demo-exp-1",
                  space_id: "demo-space",
                  category_slug: "restaurants",
                  title: "Lẩu Tứ Xuyên đường Xuân Hy — bàn 6 người",
                  expense_date: "2026-11-28",
                  expense_stage: "during_trip",
                  payer_display_name_snapshot: "Minh Nhựt",
                  foreign_currency_code: "CNY",
                  amount_foreign_minor: "80000",
                  home_currency_code: "VND",
                  amount_home_minor: "3040000",
                  fx_mode: "home_paid",
                  attachment_id: null,
                  can_edit: true,
                }}
              />

              <SpaceCard
                space={{
                  id: "demo-space",
                  name: "Thành Đô · Cửu Trại Câu 2026",
                  start_date: "2026-11-25",
                  end_date: "2026-12-02",
                  home_currency_code: "VND",
                  default_currency_code: "CNY",
                  budget_home_minor: "25000000",
                  total_spent_home_minor: "14680000",
                  status: "active",
                  role: "owner",
                  destinations: [
                    { country_code: "CN", city_label: "Thành Đô" },
                  ],
                }}
              />

              <AiDraftCard
                draft={{
                  id: "demo-draft",
                  draft_kind: "create",
                  target_expense_id: null,
                  proposal_json: {
                    title: "Cà phê sáng % Arabica",
                    categorySlug: "cafes",
                    expenseDate: "2026-11-29",
                    expenseStage: "during_trip",
                    foreignCurrency: "CNY",
                    amountForeignMinor: "3800",
                    fxMode: "manual_rate",
                    homePaidMinor: null,
                    manualRate: "3800",
                    note: null,
                  },
                  missing_fields: [],
                  status: "pending",
                  version: 1,
                }}
                homeCurrencyCode="VND"
                onConfirmCommit={async () => undefined}
                onDiscard={async () => undefined}
              />
            </div>
          </div>
        </section>

        {/* 5. Fixed Chart Series + Semantic Table Companion */}
        <section className="flex flex-col gap-4">
          <h2 className="text-[1.375rem] leading-[1.875rem] font-semibold text-foreground">
            5. Fixed Chart Series &amp; Accessible Data Table
          </h2>
          <Card className="border-border bg-card shadow-none">
            <CardContent className="grid gap-6 p-6 lg:grid-cols-2">
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={SAMPLE_CHART_SERIES} layout="vertical">
                    <XAxis type="number" hide />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={96}
                      tick={{ fill: "var(--foreground)", fontSize: 13 }}
                    />
                    <Bar dataKey="value" radius={[0, 6, 6, 0]}>
                      {SAMPLE_CHART_SERIES.map((s) => (
                        <Cell key={s.label} fill={s.hex} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="voyara-table-region">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Nhóm chi tiêu</TableHead>
                      <TableHead scope="col" className="text-right">
                        Tỷ trọng
                      </TableHead>
                      <TableHead scope="col" className="text-right">
                        Số tiền
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {SAMPLE_CHART_SERIES.map((s) => (
                      <TableRow key={s.label}>
                        <TableCell className="font-medium">{s.label}</TableCell>
                        <TableCell className="money-tabular text-right">
                          {s.pct}
                        </TableCell>
                        <TableCell className="text-right">
                          <MoneyDisplay
                            minor={s.value.toString()}
                            currencyCode="VND"
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </section>
      </main>
    </div>
  );
}
