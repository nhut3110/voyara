"use client";

import * as React from "react";
import Link from "next/link";
import { Search, Plus, RotateCcw, ReceiptText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import {
  ExpenseStageFilter,
  type StageFilterValue,
} from "@/components/shared/expense-stage-filter";
import { ExpenseRow, type ExpenseRowItem } from "@/components/shared/expense-row";
import { MoneyDisplay } from "@/components/shared/money-display";
import { CATEGORIES } from "@/lib/catalogs";
import { apiFetch } from "@/lib/api-client";
import { toast } from "sonner";

export function ExpensesListClient({
  spaceId,
  homeCurrencyCode,
  usedCurrencies,
  initialItems,
  initialNextCursor,
  initialStage,
  initialCategory,
  initialCurrency,
  initialQuery,
  canWrite,
}: {
  spaceId: string;
  homeCurrencyCode: string;
  usedCurrencies: string[];
  initialItems: ExpenseRowItem[];
  initialNextCursor: string | null;
  initialStage: StageFilterValue;
  initialCategory: string;
  initialCurrency: string;
  initialQuery: string;
  canWrite: boolean;
}) {
  const [stage, setStage] = React.useState<StageFilterValue>(initialStage);
  const [category, setCategory] = React.useState<string>(initialCategory);
  const [currency, setCurrency] = React.useState<string>(initialCurrency);
  const [query, setQuery] = React.useState<string>(initialQuery);

  const [items, setItems] = React.useState<ExpenseRowItem[]>(initialItems);
  const [nextCursor, setNextCursor] = React.useState<string | null>(
    initialNextCursor
  );
  const [loading, setLoading] = React.useState(false);
  const requestSequence = React.useRef(0);

  const hasActiveFilter =
    stage !== "all" ||
    category !== "all" ||
    currency !== "all" ||
    query.trim() !== "";

  const fetchFiltered = React.useCallback(
    async (cursor?: string | null) => {
      const sequence = ++requestSequence.current;
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        qs.set("limit", "40");
        if (stage !== "all") qs.set("expense_stages", stage);
        if (category !== "all") qs.set("category_slugs", category);
        if (currency !== "all") qs.set("currency_codes", currency);
        if (query.trim()) qs.set("q", query.trim());
        if (cursor) qs.set("cursor", cursor);

        const res = await apiFetch<{
          items: ExpenseRowItem[];
          next_cursor: string | null;
        }>(`/api/v1/spaces/${encodeURIComponent(spaceId)}/expenses?${qs.toString()}`);

        if (sequence !== requestSequence.current) return;
        if (cursor) {
          setItems((prev) => [...prev, ...res.items]);
        } else {
          setItems(res.items);
        }
        setNextCursor(res.next_cursor);
      } catch (error) {
        if (sequence === requestSequence.current) toast.error(error instanceof Error ? error.message : "Không thể tải khoản chi.");
      } finally {
        if (sequence === requestSequence.current) setLoading(false);
      }
    },
    [spaceId, stage, category, currency, query]
  );

  React.useEffect(() => {
    const onChange = () => void fetchFiltered(null);
    window.addEventListener("voyara:space-changed", onChange);
    return () => window.removeEventListener("voyara:space-changed", onChange);
  }, [fetchFiltered]);

  // Trigger refetch when filters change after initial mount
  const isFirstRender = React.useRef(true);
  React.useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void fetchFiltered(null);
    }, 220);
    return () => clearTimeout(timer);
  }, [fetchFiltered]);

  // Group items by expense_date descending
  const groupedByDate = React.useMemo(() => {
    const groups: Array<{
      date: string;
      daySubtotalMinor: bigint;
      rows: ExpenseRowItem[];
    }> = [];
    for (const item of items) {
      const last = groups[groups.length - 1];
      if (last && last.date === item.expense_date) {
        last.rows.push(item);
        last.daySubtotalMinor += BigInt(item.amount_home_minor);
      } else {
        groups.push({
          date: item.expense_date,
          daySubtotalMinor: BigInt(item.amount_home_minor),
          rows: [item],
        });
      }
    }
    return groups;
  }, [items]);

  const handleResetFilters = () => {
    setStage("all");
    setCategory("all");
    setCurrency("all");
    setQuery("");
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Stage Filter */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
        <ExpenseStageFilter value={stage} onChange={setStage} />

        {/* Semantic <search> landmark per Modern Web Guidance */}
        <search className="grid grid-cols-2 gap-3 sm:grid-cols-12">
          <div className="relative col-span-2 sm:col-span-6">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Tìm theo tên khoản chi, ghi chú hoặc người trả"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên khoản chi, người trả, ghi chú..."
              className="min-h-11 pl-10 text-base"
            />
          </div>

          <div className="sm:col-span-3">
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger
                aria-label="Lọc theo danh mục"
                className="min-h-11 text-sm"
              >
                <SelectValue placeholder="Mọi danh mục" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Mọi danh mục</SelectItem>
                {CATEGORIES.map((cat) => (
                  <SelectItem key={cat.slug} value={cat.slug}>
                    {cat.label_vi}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="sm:col-span-3">
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger
                aria-label="Lọc theo tiền tệ"
                className="min-h-11 text-sm"
              >
                <SelectValue placeholder="Mọi tiền tệ" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Mọi tiền tệ</SelectItem>
                {usedCurrencies.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </search>

        {hasActiveFilter && (
          <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs text-muted-foreground">
            <span>Đang hiển thị {items.length} khoản chi khớp bộ lọc</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleResetFilters}
              className="min-h-11 gap-1.5 text-primary"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </Button>
          </div>
        )}
      </div>

      {/* Expense Groups */}
      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          <span>Đang tải danh sách khoản chi...</span>
        </div>
      ) : groupedByDate.length === 0 ? (
        <Card className="border-border bg-card shadow-none">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
            <ReceiptText
              className="size-8 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-base font-medium text-foreground">
              {hasActiveFilter
                ? "Không có khoản chi nào khớp với bộ lọc đang chọn"
                : "Chưa có khoản chi nào trong chuyến đi"}
            </p>
            {hasActiveFilter ? (
              <Button
                type="button"
                variant="secondary"
                onClick={handleResetFilters}
                className="min-h-11"
              >
                Xóa bộ lọc để xem toàn bộ
              </Button>
            ) : (
              canWrite && (
                <Button asChild className="min-h-11 gap-2">
                  <Link href={`/s/${encodeURIComponent(spaceId)}/expenses/new`}>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Thêm khoản chi đầu tiên</span>
                  </Link>
                </Button>
              )
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          {groupedByDate.map((group) => (
            <section key={group.date} className="flex flex-col gap-2.5">
              <div className="flex items-baseline justify-between px-1">
                <h2 className="text-sm font-semibold text-muted-foreground">
                  Ngày {group.date}
                </h2>
                <MoneyDisplay
                  minor={group.daySubtotalMinor.toString()}
                  currencyCode={homeCurrencyCode}
                  variant="subtle"
                />
              </div>

              <div className="flex flex-col gap-2.5">
                {group.rows.map((exp) => (
                  <ExpenseRow
                    key={exp.id}
                    expense={exp}
                    href={`/s/${encodeURIComponent(spaceId)}/expenses/${encodeURIComponent(exp.id)}`}
                  />
                ))}
              </div>
            </section>
          ))}

          {nextCursor && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={() => void fetchFiltered(nextCursor)}
                className="min-h-11 gap-2 border-input bg-card px-6"
              >
                {loading && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                <span>Tải thêm khoản chi cũ hơn</span>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
