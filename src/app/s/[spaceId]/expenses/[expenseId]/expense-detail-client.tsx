"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Pencil, Trash2, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
import {
  ExpenseForm,
  type ExpenseFormSpaceContext,
  type ExistingExpenseForEdit,
} from "@/features/expenses/components/expense-form";
import { getCategoryBySlug } from "@/lib/catalogs";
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
  const [editing, setEditing] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  const cat = getCategoryBySlug(expense.category_slug);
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
      toast.success("Đã xóa khoản chi.");
      router.push(`/s/${encodeURIComponent(space.id)}/expenses`);
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể xóa khoản chi."
      );
      setDeleting(false);
    }
  };

  if (editing && canMutate) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground">
            Chỉnh sửa khoản chi
          </h1>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setEditing(false)}
            className="min-h-11"
          >
            Quay lại xem chi tiết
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
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={`/s/${encodeURIComponent(space.id)}/expenses`}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          <span>Danh sách khoản chi</span>
        </Link>

        {canMutate ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditing(true)}
              className="min-h-11 gap-1.5"
            >
              <Pencil className="size-4" aria-hidden="true" />
              <span>Chỉnh sửa</span>
            </Button>

            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleting}
                  className="min-h-11 gap-1.5"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  <span>Xóa</span>
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Xóa khoản chi này?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Khoản chi <strong>{expense.title}</strong> sẽ được gỡ khỏi tổng chi và thống kê của chuyến đi.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="min-h-11">Hủy</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => void handleDelete()}
                    className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Xác nhận xóa
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        ) : (
          <Badge variant="outline" className="gap-1.5 py-1">
            <Lock className="size-3.5" aria-hidden="true" />
            <span>
              {space.status === "archived"
                ? "Chuyến đi đã lưu trữ"
                : "Chỉ người tạo hoặc Chủ sở hữu được sửa"}
            </span>
          </Badge>
        )}
      </div>

      <Card className="border-border bg-card shadow-card">
        <CardContent className="flex flex-col gap-6 p-6">
          <div className="flex items-start gap-4">
            <CategoryIcon categorySlug={expense.category_slug} size="lg" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <ExpenseStageBadge stage={expense.expense_stage} />
                <span className="text-sm text-muted-foreground">
                  {cat?.label_vi ?? expense.category_slug}
                </span>
              </div>
              <h1 className="text-2xl font-semibold text-foreground break-words">
                {expense.title}
              </h1>
            </div>
          </div>

          <div className="rounded-xl bg-muted/60 p-4">
            <span className="text-xs font-medium text-muted-foreground">
              Số tiền thanh toán đầy đủ
            </span>
            <div className="mt-1">
              <MoneyDisplay
                minor={expense.amount_foreign_minor}
                currencyCode={expense.foreign_currency_code}
                variant="hero"
              />
            </div>

            {isCrossCurrency && (
              <div className="mt-3 flex flex-col gap-1 border-t border-border pt-3 text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-muted-foreground">
                    Giá trị quy đổi ({expense.home_currency_code}):
                  </span>
                  <MoneyDisplay
                    minor={expense.amount_home_minor}
                    currencyCode={expense.home_currency_code}
                    variant="row"
                  />
                </div>
                <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                  <span>Tỉ giá lưu sổ:</span>
                  <span className="money-tabular font-medium text-foreground">
                    1 {expense.foreign_currency_code} ={" "}
                    {formatDisplayRate(expense.rate_home_per_foreign, 6, "vi-VN")}{" "}
                    {expense.home_currency_code}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                  <span>Nguồn quy đổi:</span>
                  <span>
                    {expense.fx_mode === "api_quote"
                      ? `Tham khảo · ${expense.fx_provider ?? "Frankfurter"}${expense.fx_observed_date ? ` · dữ liệu ${expense.fx_observed_date}` : ""}`
                      : expense.fx_mode === "home_paid"
                        ? "Suy ra từ số tiền thực trả"
                        : "Tỉ giá nhập tay"}
                  </span>
                </div>
              </div>
            )}
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-xl border border-border p-3.5">
              <dt className="text-xs text-muted-foreground">Ngày thanh toán</dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {expense.expense_date}
              </dd>
            </div>
            <div className="rounded-xl border border-border p-3.5">
              <dt className="text-xs text-muted-foreground">Người thanh toán</dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {expense.payer_display_name_snapshot}
              </dd>
            </div>
          </dl>

          {expense.note && (
            <div className="flex flex-col gap-1.5 rounded-xl border border-border p-4">
              <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                Ghi chú
              </h2>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                {expense.note}
              </p>
            </div>
          )}

          {expense.attachment_id && (
            <div className="flex flex-col gap-2">
              <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                Ảnh kỷ niệm / hóa đơn đính kèm
              </h2>
              <img
                src={`/api/v1/spaces/${encodeURIComponent(space.id)}/attachments/${encodeURIComponent(expense.attachment_id)}/content`}
                alt={`Ảnh đính kèm cho khoản chi ${expense.title}`}
                className="max-h-[28rem] w-full rounded-xl border border-border bg-muted object-contain"
              />
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            Phiên bản bản ghi: v{expense.version} · Cập nhật lần cuối:{" "}
            {new Date(expense.updated_at).toLocaleString("vi-VN")}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
