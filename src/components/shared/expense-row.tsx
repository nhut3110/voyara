import * as React from "react";
import Link from "next/link";
import { Image as ImageIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CategoryIcon } from "@/components/shared/category-icon";
import { MoneyDisplay } from "@/components/shared/money-display";
import { ExpenseStageBadge } from "@/components/shared/expense-stage-filter";
import { getCategoryBySlug } from "@/lib/catalogs";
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

const FX_MODE_LABEL: Record<FxMode, string | null> = {
  identity: null,
  api_quote: "Frankfurter",
  home_paid: "Thực trả",
  manual_rate: "Tỉ giá tay",
};

export function ExpenseRow({
  expense,
  href,
}: {
  expense: ExpenseRowItem;
  href?: string;
}) {
  const cat = getCategoryBySlug(expense.category_slug);
  const isCrossCurrency =
    expense.foreign_currency_code.toUpperCase() !==
    expense.home_currency_code.toUpperCase();
  const fxBadge = FX_MODE_LABEL[expense.fx_mode];

  const content = (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-input sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3.5">
        <CategoryIcon categorySlug={expense.category_slug} size="md" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-foreground break-words">
              {expense.title}
            </span>
            {expense.expense_stage !== "during_trip" && (
              <ExpenseStageBadge stage={expense.expense_stage} />
            )}
            {expense.attachment_id && (
              <span
                title="Có ảnh đính kèm"
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
              >
                <ImageIcon className="size-3.5" aria-hidden="true" />
                <span>Ảnh</span>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span>{cat?.label_vi ?? expense.category_slug}</span>
            <span aria-hidden="true">·</span>
            <span>Chi bởi {expense.payer_display_name_snapshot}</span>
            {isCrossCurrency && fxBadge && (
              <>
                <span aria-hidden="true">·</span>
                <Badge variant="outline" className="text-xs font-normal">
                  {fxBadge}
                </Badge>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col items-end justify-center gap-0.5 pl-13 sm:pl-4 sm:text-right">
        <MoneyDisplay
          minor={expense.amount_foreign_minor}
          currencyCode={expense.foreign_currency_code}
          variant="row"
        />
        {isCrossCurrency && (
          <MoneyDisplay
            minor={expense.amount_home_minor}
            currencyCode={expense.home_currency_code}
            variant="subtle"
          />
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {content}
      </Link>
    );
  }

  return content;
}
