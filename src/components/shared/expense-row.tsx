"use client";

import * as React from "react";
import Link from "next/link";
import { Image as ImageIcon } from "lucide-react";
import { CategoryIcon } from "@/components/shared/category-icon";
import { MoneyDisplay } from "@/components/shared/money-display";
import type { OnlineMember } from "@/components/shared/space-collaboration";
import { getCategoryLabel } from "@/lib/catalogs";
import { useAppLocale, useAppTranslations } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { ExpenseStage, FxMode } from "@/lib/money";

export interface ExpenseRowItem {
  id: string;
  space_id: string;
  category_slug: string;
  title: string;
  expense_date: string;
  expense_stage: ExpenseStage;
  payer_display_name_snapshot: string;
  foreign_currency_code: string;
  amount_foreign_minor: string;
  home_currency_code: string;
  amount_home_minor: string;
  fx_mode: FxMode;
  attachment_id: string | null;
  can_edit: boolean;
}

export function ExpenseRow({
  expense,
  href,
  variant = "card",
}: {
  expense: ExpenseRowItem;
  href?: string;
  variant?: "card" | "list";
}) {
  const locale = useAppLocale();
  const tCommon = useAppTranslations("common");
  const tCollab = useAppTranslations("collab");
  const [activeEditor, setActiveEditor] = React.useState<string | null>(null);

  React.useEffect(() => {
    const onPresence = (event: Event) => {
      const detail = (
        event as CustomEvent<{ spaceId?: string; members?: OnlineMember[] }>
      ).detail;
      if (!detail || detail.spaceId !== expense.space_id) return;
      const match = detail.members?.find(
        (m) => m.editing_expense_id === expense.id
      );
      setActiveEditor(match ? match.display_name : null);
    };
    window.addEventListener("voyara:presence", onPresence);
    return () => window.removeEventListener("voyara:presence", onPresence);
  }, [expense.id, expense.space_id]);

  const catLabel = getCategoryLabel(expense.category_slug, locale);
  const isCrossCurrency =
    expense.foreign_currency_code.toUpperCase() !==
    expense.home_currency_code.toUpperCase();
  const stageTag =
    expense.expense_stage === "preparation"
      ? tCommon("stagePrep")
      : expense.expense_stage === "after_trip"
        ? tCommon("stageAfter")
        : null;

  const content = (
    <div
      className={cn(
        "cv-auto group flex items-center justify-between gap-3 transition-colors duration-150",
        variant === "card"
          ? "liquid-card rounded-2xl px-3.5 py-3 hover:border-primary/40 sm:px-4"
          : "px-3.5 py-3 hover:bg-secondary/35 sm:px-4"
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <CategoryIcon categorySlug={expense.category_slug} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[0.9375rem] leading-5 font-semibold text-foreground transition-colors group-hover:text-primary">
              {expense.title}
            </span>
            {expense.attachment_id && (
              <ImageIcon
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-label="Receipt"
              />
            )}
            {activeEditor && (
              <span className="liquid-pill inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium text-foreground">
                <span
                  aria-hidden="true"
                  className="animate-pulse-dot size-1.5 rounded-full bg-primary"
                />
                <span className="max-w-20 truncate">{activeEditor}</span>
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
            <span className="truncate">{catLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">
              {expense.payer_display_name_snapshot}
            </span>
            {stageTag && (
              <>
                <span aria-hidden="true">·</span>
                <span className="shrink-0 font-medium text-primary">
                  {stageTag}
                </span>
              </>
            )}
            {activeEditor && (
              <span className="sr-only">
                {tCollab("editingPill")}: {activeEditor}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end justify-center text-right">
        <MoneyDisplay
          minor={expense.amount_foreign_minor}
          currencyCode={expense.foreign_currency_code}
          variant="row"
          className="justify-end text-[0.9375rem] leading-5"
        />
        {isCrossCurrency && (
          <MoneyDisplay
            minor={expense.amount_home_minor}
            currencyCode={expense.home_currency_code}
            variant="subtle"
            className="mt-0.5 justify-end text-xs leading-4"
          />
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className={cn(
          "block transition-transform duration-150 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
          variant === "card"
            ? "rounded-2xl"
            : "first:rounded-t-[20px] last:rounded-b-[20px]"
        )}
      >
        {content}
      </Link>
    );
  }

  return content;
}
