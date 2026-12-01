"use client";

import * as React from "react";
import Link from "next/link";
import {
  Loader2,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ExpenseStageFilter,
  type StageFilterValue,
} from "@/components/shared/expense-stage-filter";
import {
  ExpenseRow,
  type ExpenseRowItem,
} from "@/components/shared/expense-row";
import { MoneyDisplay } from "@/components/shared/money-display";
import { CATEGORIES, getCategoryLabel } from "@/lib/catalogs";
import { useAppLocale, useAppTranslations } from "@/i18n/client";
import { apiFetch } from "@/lib/api-client";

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
  const locale = useAppLocale();
  const t = useAppTranslations("expenses");
  const tCommon = useAppTranslations("common");

  const [stage, setStage] = React.useState<StageFilterValue>(initialStage);
  const [category, setCategory] = React.useState<string>(initialCategory);
  const [currency, setCurrency] = React.useState<string>(initialCurrency);
  const [query, setQuery] = React.useState<string>(initialQuery);
  const [filtersOpen, setFiltersOpen] = React.useState(
    initialStage !== "all" || initialCategory !== "all" || initialCurrency !== "all"
  );

  const [items, setItems] = React.useState<ExpenseRowItem[]>(initialItems);
  const [nextCursor, setNextCursor] = React.useState<string | null>(
    initialNextCursor
  );
  // Apply refreshed cached data without resetting active local filters.
  const [previousInitialItems, setPreviousInitialItems] = React.useState(initialItems);
  if (previousInitialItems !== initialItems) {
    setPreviousInitialItems(initialItems);
    if (stage === initialStage && category === initialCategory && currency === initialCurrency && query === initialQuery) {
      setItems(initialItems);
      setNextCursor(initialNextCursor);
    }
  }
  const [loading, setLoading] = React.useState(false);
  const requestSequence = React.useRef(0);

  const secondaryFilterCount =
    (stage !== "all" ? 1 : 0) + (category !== "all" ? 1 : 0) + (currency !== "all" ? 1 : 0);
  const hasActiveFilter =
    stage !== "all" || secondaryFilterCount > 0 || query.trim() !== "";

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
        }>(
          `/api/v1/spaces/${encodeURIComponent(spaceId)}/expenses?${qs.toString()}`
        );

        if (sequence !== requestSequence.current) return;
        if (cursor) {
          setItems((prev) => [...prev, ...res.items]);
        } else {
          setItems(res.items);
        }
        setNextCursor(res.next_cursor);
      } catch (error) {
        if (sequence === requestSequence.current) {
          toast.error(
            error instanceof Error ? error.message : tCommon("retry")
          );
        }
      } finally {
        if (sequence === requestSequence.current) setLoading(false);
      }
    },
    [spaceId, stage, category, currency, query, tCommon]
  );

  React.useEffect(() => {
    const onChange = () => void fetchFiltered(null);
    window.addEventListener("voyara:space-changed", onChange);
    return () => window.removeEventListener("voyara:space-changed", onChange);
  }, [fetchFiltered]);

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
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2.5">
        <search className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label={t("searchPlaceholder")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("searchPlaceholder")}
                className="liquid-card rounded-full border-hairline pl-10"
              />
            </div>

            <Button
              type="button"
              variant={
                filtersOpen || secondaryFilterCount > 0
                  ? "secondary"
                  : "outline"
              }
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
              className="shrink-0 gap-1.5 rounded-full px-3.5"
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              <span>{t("filterBtn")}</span>
              {secondaryFilterCount > 0 && (
                <Badge className="font-code ml-0.5 size-5 justify-center rounded-full p-0 text-xs">
                  {secondaryFilterCount}
                </Badge>
              )}
            </Button>
          </div>

          {filtersOpen && (
            <div className="liquid-card animate-fade-up grid grid-cols-2 gap-2.5 rounded-2xl p-3">
              <ExpenseStageFilter value={stage} onChange={setStage} className="col-span-2" />
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger aria-label={t("categoryLabel")}>
                  <SelectValue placeholder={t("allCategories")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("allCategories")}</SelectItem>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat.slug} value={cat.slug}>
                      {getCategoryLabel(cat, locale)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger aria-label={t("currencyLabel")}>
                  <SelectValue placeholder={t("allCurrencies")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("allCurrencies")}</SelectItem>
                  {usedCurrencies.map((c) => (
                    <SelectItem key={c} value={c} className="font-code">
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </search>

        {hasActiveFilter && (
          <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
            <span className="font-code">{items.length}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleResetFilters}
              className="gap-1 rounded-full px-2.5 text-xs text-primary"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>{tCommon("clearFilter")}</span>
            </Button>
          </div>
        )}
      </div>

      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          <span>{tCommon("loading")}</span>
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="liquid-card flex flex-col items-center justify-center gap-3 rounded-3xl py-12 text-center">
          <div className="liquid-pill flex size-11 items-center justify-center rounded-2xl text-primary">
            <ReceiptText className="size-5" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-foreground">
            {hasActiveFilter ? t("emptyFiltered") : t("emptySpace")}
          </p>
          {hasActiveFilter ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleResetFilters}
              className="rounded-full"
            >
              {tCommon("clearFilter")}
            </Button>
          ) : (
            canWrite && (
              <Button asChild size="sm" className="gap-1.5 rounded-full px-4">
                <Link href={`/s/${encodeURIComponent(spaceId)}/expenses/new`}>
                  <Plus className="size-4" aria-hidden="true" />
                  <span>{t("addBtn")}</span>
                </Link>
              </Button>
            )
          )}
        </div>
      ) : (
        <div className="stagger flex flex-col gap-5">
          {groupedByDate.map((group, idx) => (
            <section
              key={group.date}
              style={{ "--i": Math.min(idx, 6) } as React.CSSProperties}
              className="flex flex-col gap-2"
            >
              <div className="flex items-baseline justify-between px-1.5">
                <h2 className="font-code text-xs font-semibold tracking-wider text-muted-foreground">
                  {group.date}
                </h2>
                <MoneyDisplay
                  minor={group.daySubtotalMinor.toString()}
                  currencyCode={homeCurrencyCode}
                  variant="subtle"
                  className="text-xs font-semibold"
                />
              </div>

              <div className="liquid-card divide-y divide-hairline overflow-hidden rounded-[20px]">
                {group.rows.map((exp) => (
                  <ExpenseRow
                    key={exp.id}
                    expense={exp}
                    variant="list"
                    href={`/s/${encodeURIComponent(spaceId)}/expenses/${encodeURIComponent(exp.id)}`}
                  />
                ))}
              </div>
            </section>
          ))}

          {nextCursor && (
            <div className="flex justify-center pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={() => void fetchFiltered(nextCursor)}
                className="gap-2 rounded-full px-6"
              >
                {loading && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                <span>+</span>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
