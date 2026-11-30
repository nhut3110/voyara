"use client";

import * as React from "react";
import { Check, Trash2, AlertTriangle, Loader2 } from "lucide-react";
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
import { EXPENSE_STAGE_LABELS_VI } from "@/components/shared/expense-stage-filter";
import { getCategoryBySlug } from "@/lib/catalogs";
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
  const prop = draft.proposal_json;
  const [stageOverride, setStageOverride] = React.useState<ExpenseStage>(
    prop.expenseStage ?? "during_trip"
  );
  const cat = getCategoryBySlug(prop.categorySlug);

  if (draft.status === "committed") {
    return (
      <Card className="border-border bg-success/50 shadow-none">
        <CardContent className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2.5 text-sm font-medium text-success-foreground">
            <Check className="size-4 shrink-0" aria-hidden="true" />
            <span>Đã xác nhận lưu: {prop.title}</span>
          </div>
          <Badge className="bg-success text-success-foreground">Đã lưu vào sổ</Badge>
        </CardContent>
      </Card>
    );
  }

  if (draft.status === "discarded") {
    return null;
  }

  const missingAmount = !prop.amountForeignMinor;
  const needsStageChoice = !prop.expenseStage;
  const blockingFields = (draft.missing_fields ?? []).filter(field => field !== "expense_stage");

  return (
    <Card className="border-primary/35 bg-card shadow-card">
      <CardContent className="flex flex-col gap-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {onToggleSelectBatch && !missingAmount && (
              <div className="pt-1">
                <Checkbox
                  checked={Boolean(selectedForBatch)}
                  onCheckedChange={(c) => onToggleSelectBatch(Boolean(c))}
                  aria-label={`Chọn thẻ nháp ${prop.title}`}
                />
              </div>
            )}
            <CategoryIcon categorySlug={prop.categorySlug || "other"} size="md" />
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">
                  {draft.draft_kind === "create"
                    ? "Đề xuất thêm mới"
                    : draft.draft_kind === "update"
                      ? "Đề xuất cập nhật"
                      : "Đề xuất xóa"}
                </Badge>
                <span className="text-base font-semibold text-foreground">
                  {prop.title || "Khoản chi nháp"}
                </span>
              </div>
              <span className="text-sm text-muted-foreground">
                {cat?.label_vi ?? prop.categorySlug} · Ngày {prop.expenseDate}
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
          {prop.expenseStage && <p>Giai đoạn: {EXPENSE_STAGE_LABELS_VI[prop.expenseStage]}</p>}
          <p>Người chi: {prop.payer?.kind === "external" ? prop.payer.name : prop.payer ? "Thành viên đã chọn" : "Bạn"}</p>
          {(prop.derivedRatePreview || prop.manualRate) && <p>1 {prop.foreignCurrency} = {prop.derivedRatePreview || prop.manualRate} {homeCurrencyCode} · {prop.fxMode === "home_paid" ? "Suy ra từ tiền thực trả" : prop.fxMode === "manual_rate" ? "Tỉ giá bạn cung cấp" : "Quy đổi"}</p>}
          {prop.fxMode === "api_quote" && <p>Sử dụng tỉ giá tham khảo API khi xác nhận lưu.</p>}
          {prop.note && <p className="whitespace-pre-wrap">Ghi chú: {prop.note}</p>}
          {blockingFields.length > 0 && <p role="alert" className="text-destructive">Thẻ còn thông tin thiếu hoặc mâu thuẫn. Hãy bổ sung cho trợ lý trước khi lưu.</p>}
        </div>

        {(needsStageChoice || missingAmount) && (
          <div className="flex flex-col gap-2.5 rounded-lg bg-warning p-3 text-sm text-warning-foreground">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <span>
                {missingAmount
                  ? "Thẻ nháp chưa đủ số tiền. Hãy trả lời bổ sung số tiền cho Trợ lý trước khi lưu."
                  : "Khoản chi nằm ngoài ngày chuyến đi dự kiến — vui lòng chọn giai đoạn:"}
              </span>
            </div>
            {needsStageChoice && (
              <Select
                value={stageOverride}
                onValueChange={(v) => setStageOverride(v as ExpenseStage)}
              >
                <SelectTrigger className="min-h-11 bg-card text-foreground">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(
                    ["preparation", "during_trip", "after_trip"] as const
                  ).map((st) => (
                    <SelectItem key={st} value={st}>
                      {EXPENSE_STAGE_LABELS_VI[st]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => void onDiscard()}
            className="min-h-11 gap-1.5 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-4" aria-hidden="true" />
            <span>Bỏ thẻ nháp</span>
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
            className="min-h-11 gap-1.5"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
            <span>Lưu khoản chi</span>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
