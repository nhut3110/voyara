"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Lock, Pencil, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { CategoryIcon } from "@/components/shared/category-icon";
import { MoneyDisplay } from "@/components/shared/money-display";
import { ExpenseStageBadge } from "@/components/shared/expense-stage-filter";
import type { OnlineMember } from "@/components/shared/space-collaboration";
import {
  ExpenseForm,
  type ExistingExpenseForEdit,
  type ExpenseFormSpaceContext,
} from "@/features/expenses/components/expense-form";
import { getCategoryLabel } from "@/lib/catalogs";
import { useAppLocale, useAppTranslations } from "@/i18n/client";
import { formatDisplayRate } from "@/lib/money";
import { apiFetch } from "@/lib/api-client";

interface FullExpenseDetail extends ExistingExpenseForEdit {
  payer_display_name_snapshot: string;
  home_currency_code: string;
  fx_observed_date: string | null;
  fx_provider: string | null;
  can_edit: boolean;
  created_at: string;
  updated_at: string;
}

export function ExpenseDetailClient({
  space,
  expense,
  actorUserId,
  todayInSpaceTimezone,
}: {
  space: ExpenseFormSpaceContext & { status: "active" | "archived" };
  expense: FullExpenseDetail;
  actorUserId: string;
  todayInSpaceTimezone: string;
}) {
  const router = useRouter();
  const locale = useAppLocale();
  const t = useAppTranslations("expenses");
  const tCommon = useAppTranslations("common");
  const tCollab = useAppTranslations("collab");

  const [editing, setEditing] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [coViewers, setCoViewers] = React.useState<string[]>([]);

  React.useEffect(() => {
    const onPresence = (event: Event) => {
      const detail = (
        event as CustomEvent<{ spaceId?: string; members?: OnlineMember[] }>
      ).detail;
      if (!detail || detail.spaceId !== space.id) return;
      const names = (detail.members ?? [])
        .filter(
          (m) => m.editing_expense_id === expense.id && m.user_id !== actorUserId
        )
        .map((m) => m.display_name);
      setCoViewers(names);
    };
    window.addEventListener("voyara:presence", onPresence);
    return () => window.removeEventListener("voyara:presence", onPresence);
  }, [space.id, expense.id, actorUserId]);

  const catLabel = getCategoryLabel(expense.category_slug, locale);
  const canMutate = expense.can_edit && space.status === "active";
  const isCrossCurrency =
    expense.foreign_currency_code !== expense.home_currency_code;

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await apiFetch(
        `/api/v1/spaces/${encodeURIComponent(space.id)}/expenses/${encodeURIComponent(expense.id)}`,
        {
          method: "DELETE",
          body: { expected_version: expense.version },
        }
      );
      toast.success(locale === "en" ? "Expense deleted." : "Đã xóa khoản chi.");
      router.push(`/s/${encodeURIComponent(space.id)}/expenses`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tCommon("retry"));
      setDeleting(false);
    }
  };

  if (editing && canMutate) {
    return (
      <div className="mx-auto flex max-w-[600px] flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl leading-7 font-bold tracking-tight text-foreground sm:text-2xl">
            {tCommon("edit")}
          </h1>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setEditing(false)}
            className="rounded-full"
          >
            {tCommon("cancel")}
          </Button>
        </div>

        <ExpenseForm
          space={space}
          actorUserId={actorUserId}
          todayInSpaceTimezone={todayInSpaceTimezone}
          existing={expense}
          onSuccess={() => setEditing(false)}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`/s/${encodeURIComponent(space.id)}/expenses`}
          className="liquid-card inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-xs sm:text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          <span>{t("title")}</span>
        </Link>

        {canMutate ? (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setEditing(true)}
              className="gap-1.5 rounded-full px-3.5"
            >
              <Pencil className="size-3.5" aria-hidden="true" />
              <span>{tCommon("edit")}</span>
            </Button>

            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={deleting}
                  aria-label={tCommon("delete")}
                  className="size-10 rounded-full text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {tCommon("delete")} — {expense.title}?
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    {locale === "en"
                      ? "This entry will be removed from trip totals and analytics."
                      : "Khoản chi sẽ bị gỡ khỏi tổng chi và thống kê."}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={() => void handleDelete()}
                  >
                    {tCommon("delete")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        ) : (
          <Badge variant="outline" className="gap-1 py-1">
            <Lock className="size-3.5" aria-hidden="true" />
            <span>{tCommon("roleViewer")}</span>
          </Badge>
        )}
      </div>

      {coViewers.length > 0 && (
        <div className="liquid-pill animate-fade-in flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs text-foreground">
          <Users className="size-3.5 text-primary" aria-hidden="true" />
          <span>
            {tCollab("editingNow")}: <strong>{coViewers.join(", ")}</strong>
          </span>
        </div>
      )}

      <div className="liquid-glass liquid-interactive flex flex-col gap-5 rounded-3xl p-5 sm:p-6">
        <div className="flex items-start gap-3.5">
          <CategoryIcon categorySlug={expense.category_slug} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <ExpenseStageBadge stage={expense.expense_stage} />
              <span className="text-xs text-muted-foreground">{catLabel}</span>
            </div>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-foreground break-words">
              {expense.title}
            </h1>
          </div>
        </div>

        <div className="rounded-2xl border border-hairline bg-card/65 p-4">
          <MoneyDisplay
            minor={expense.amount_foreign_minor}
            currencyCode={expense.foreign_currency_code}
            variant="hero"
          />

          {isCrossCurrency && (
            <div className="mt-3 flex flex-col gap-1.5 border-t border-dashed border-border pt-3 text-xs">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="text-muted-foreground">≈</span>
                <MoneyDisplay
                  minor={expense.amount_home_minor}
                  currencyCode={expense.home_currency_code}
                  variant="row"
                />
              </div>
              <div className="flex items-baseline justify-between gap-2 text-muted-foreground">
                <span>FX</span>
                <span className="font-code font-medium text-foreground">
                  1 {expense.foreign_currency_code} ={" "}
                  {formatDisplayRate(
                    expense.rate_home_per_foreign,
                    6,
                    locale === "en" ? "en-US" : "vi-VN"
                  )}{" "}
                  {expense.home_currency_code}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 text-muted-foreground">
                <span>Source</span>
                <span>
                  {expense.fx_mode === "api_quote"
                    ? `${expense.fx_provider ?? "Frankfurter"}${expense.fx_observed_date ? ` · ${expense.fx_observed_date}` : ""}`
                    : expense.fx_mode === "home_paid"
                      ? t("fxHomePaid")
                      : t("fxManualRate")}
                </span>
              </div>
            </div>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl border border-hairline bg-card/55 p-3">
            <dt className="text-xs text-muted-foreground">{t("dateLabel")}</dt>
            <dd className="font-code mt-0.5 font-semibold text-foreground">
              {expense.expense_date}
            </dd>
          </div>
          <div className="rounded-2xl border border-hairline bg-card/55 p-3">
            <dt className="text-xs text-muted-foreground">{t("payerLabel")}</dt>
            <dd className="mt-0.5 truncate font-semibold text-foreground">
              {expense.payer_display_name_snapshot}
            </dd>
          </div>
        </dl>

        {expense.note && (
          <div className="rounded-2xl border border-hairline bg-card/55 p-3.5">
            <h2 className="text-xs font-medium text-muted-foreground">
              {t("noteLabel")}
            </h2>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
              {expense.note}
            </p>
          </div>
        )}

        {expense.attachment_id && (
          <img
            src={`/api/v1/spaces/${encodeURIComponent(space.id)}/attachments/${encodeURIComponent(expense.attachment_id)}/content`}
            alt={expense.title}
            className="max-h-[26rem] w-full rounded-2xl border border-hairline bg-muted object-contain"
          />
        )}
      </div>
    </div>
  );
}
