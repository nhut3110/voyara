"use client";

import * as React from "react";
import { AlertTriangle, Check, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CategoryIcon } from "@/components/shared/category-icon";
import { MoneyDisplay } from "@/components/shared/money-display";
import { getCategoryLabel } from "@/lib/catalogs";
import { useAppLocale, useAppTranslations } from "@/i18n/client";
import type { ExpenseStage, FxMode } from "@/lib/money";

export interface AiDraftItem {
  id: string;
  draft_kind: "create" | "update" | "delete";
  target_expense_id: string | null;
  proposal_json: {
    title: string;
    categorySlug: string;
    expenseDate: string;
    expenseStage: ExpenseStage | null;
    foreignCurrency: string;
    amountForeignMinor: string | null;
    fxMode: FxMode;
    homePaidMinor: string | null;
    amountHomeMinorPreview?: string | null;
    derivedRatePreview?: string | null;
    payer?: { kind: "member" | "external"; name?: string | null } | null;
    manualRate: string | null;
    note: string | null;
    missingFields?: string[];
  };
  missing_fields: string[];
  status: "pending" | "committed" | "discarded";
  version: number;
}

interface AiDraftCardProps {
  draft: AiDraftItem;
  homeCurrencyCode: string;
  selectedForBatch?: boolean;
  onToggleSelectBatch?: (checked: boolean) => void;
  onConfirmCommit: (options: {
    overrideStage?: ExpenseStage;
    acknowledgeStageMismatch?: boolean;
    acceptStaleFx?: boolean;
  }) => Promise<void>;
  onDiscard: () => Promise<void>;
  busy?: boolean;
}

export function AiDraftCard({
  draft,
  homeCurrencyCode,
  selectedForBatch,
  onToggleSelectBatch,
  onConfirmCommit,
  onDiscard,
  busy = false,
}: AiDraftCardProps) {
  const locale = useAppLocale();
  const isEn = locale === "en";
  const tCommon = useAppTranslations("common");
  const prop = draft.proposal_json;
  const [stageOverride, setStageOverride] = React.useState<ExpenseStage>(
    prop.expenseStage ?? "during_trip"
  );

  const stageLabels: Record<ExpenseStage, string> = {
    preparation: tCommon("stagePrep"),
    during_trip: tCommon("stageDuring"),
    after_trip: tCommon("stageAfter"),
  };

  if (draft.status === "committed") {
    return (
      <Card className="border-hairline bg-success/60 shadow-none">
        <CardContent className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2.5 text-sm font-medium text-success-foreground">
            <Check className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {isEn ? `Saved: ${prop.title}` : `Đã xác nhận lưu: ${prop.title}`}
            </span>
          </div>
          <Badge variant="success">{isEn ? "Saved" : "Đã lưu vào sổ"}</Badge>
        </CardContent>
      </Card>
    );
  }

  if (draft.status === "discarded") {
    return null;
  }

  const missingAmount = !prop.amountForeignMinor;
  const needsStageChoice = !prop.expenseStage;
  const blockingFields = (draft.missing_fields ?? []).filter(
    (field) => field !== "expense_stage"
  );

  return (
    <Card elevation="glass" className="border-primary/35 rounded-3xl">
      <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {onToggleSelectBatch && !missingAmount && (
              <div className="pt-1">
                <Checkbox
                  checked={Boolean(selectedForBatch)}
                  onCheckedChange={(c) => onToggleSelectBatch(Boolean(c))}
                  aria-label={prop.title}
                />
              </div>
            )}
            <CategoryIcon
              categorySlug={prop.categorySlug || "other"}
              size="md"
            />
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">
                  {draft.draft_kind === "create"
                    ? isEn
                      ? "New expense"
                      : "Đề xuất thêm mới"
                    : draft.draft_kind === "update"
                      ? isEn
                        ? "Update expense"
                        : "Đề xuất cập nhật"
                      : isEn
                        ? "Delete expense"
                        : "Đề xuất xóa"}
                </Badge>
                <span className="text-base font-semibold text-foreground">
                  {prop.title || (isEn ? "Draft expense" : "Khoản chi nháp")}
                </span>
              </div>
              <span className="text-sm text-muted-foreground">
                {getCategoryLabel(prop.categorySlug, locale)} ·{" "}
                {prop.expenseDate}
              </span>
            </div>
          </div>

          {prop.amountForeignMinor && (
            <div className="text-right">
              <MoneyDisplay
                minor={prop.amountForeignMinor}
                currencyCode={prop.foreignCurrency}
                variant="row"
              />
              {(prop.amountHomeMinorPreview || prop.homePaidMinor) && (
                <div className="mt-0.5">
                  <MoneyDisplay
                    minor={prop.amountHomeMinorPreview || prop.homePaidMinor!}
                    currencyCode={homeCurrencyCode}
                    variant="subtle"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-1 text-sm text-muted-foreground">
          {prop.expenseStage && (
            <p>
              {isEn ? "Stage" : "Giai đoạn"}: {stageLabels[prop.expenseStage]}
            </p>
          )}
          <p>
            {isEn ? "Paid by" : "Người chi"}:{" "}
            {prop.payer?.kind === "external"
              ? prop.payer.name
              : prop.payer
                ? isEn
                  ? "Selected member"
                  : "Thành viên đã chọn"
                : tCommon("you")}
          </p>
          {(prop.derivedRatePreview || prop.manualRate) && (
            <p className="font-code text-xs text-foreground/85">
              1 {prop.foreignCurrency} ={" "}
              {prop.derivedRatePreview || prop.manualRate} {homeCurrencyCode}
            </p>
          )}
          {prop.fxMode === "api_quote" && (
            <p>
              {isEn
                ? "Uses reference FX rate upon confirmation."
                : "Sử dụng tỉ giá tham khảo API khi xác nhận lưu."}
            </p>
          )}
          {prop.note && (
            <p className="whitespace-pre-wrap">
              {isEn ? "Note" : "Ghi chú"}: {prop.note}
            </p>
          )}
          {blockingFields.length > 0 && (
            <p role="alert" className="text-destructive">
              {isEn
                ? "Some details are missing. Reply to the assistant before saving."
                : "Thẻ còn thông tin thiếu hoặc mâu thuẫn. Hãy bổ sung cho trợ lý trước khi lưu."}
            </p>
          )}
        </div>

        {(needsStageChoice || missingAmount) && (
          <div className="flex flex-col gap-2.5 rounded-2xl bg-warning p-3 text-sm text-warning-foreground">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <span>
                {missingAmount
                  ? isEn
                    ? "Amount is missing — reply with the amount before saving."
                    : "Thẻ nháp chưa đủ số tiền. Hãy trả lời bổ sung số tiền cho Trợ lý trước khi lưu."
                  : isEn
                    ? "Expense date is outside trip dates — choose a stage:"
                    : "Khoản chi nằm ngoài ngày chuyến đi dự kiến — vui lòng chọn giai đoạn:"}
              </span>
            </div>
            {needsStageChoice && (
              <Select
                value={stageOverride}
                onValueChange={(v) => setStageOverride(v as ExpenseStage)}
              >
                <SelectTrigger className="bg-card text-foreground">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(
                    ["preparation", "during_trip", "after_trip"] as const
                  ).map((st) => (
                    <SelectItem key={st} value={st}>
                      {stageLabels[st]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => void onDiscard()}
            className="gap-1.5 rounded-full text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-4" aria-hidden="true" />
            <span>{isEn ? "Discard" : "Bỏ thẻ nháp"}</span>
          </Button>
          <Button
            type="button"
            disabled={busy || missingAmount || blockingFields.length > 0}
            onClick={() =>
              void onConfirmCommit({
                overrideStage: prop.expenseStage ?? stageOverride,
                acknowledgeStageMismatch: true,
                acceptStaleFx: false,
              })
            }
            className="gap-1.5 rounded-full"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
            <span>{isEn ? "Save expense" : "Lưu khoản chi"}</span>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
