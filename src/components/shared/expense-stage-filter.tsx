"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppTranslations } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { ExpenseStage } from "@/lib/money";

export type StageFilterValue = "all" | ExpenseStage;

export const EXPENSE_STAGE_LABELS_VI: Record<ExpenseStage, string> = {
  preparation: "Chuẩn bị",
  during_trip: "Trong chuyến đi",
  after_trip: "Sau chuyến đi",
};

interface ExpenseStageFilterProps {
  value: StageFilterValue;
  onChange: (next: StageFilterValue) => void;
  className?: string;
}

export function ExpenseStageFilter({
  value,
  onChange,
  className,
}: ExpenseStageFilterProps) {
  const t = useAppTranslations("common");

  const items: Array<{ val: StageFilterValue; label: string }> = [
    { val: "all", label: t("stageAllPeriods") },
    { val: "preparation", label: t("stagePrep") },
    { val: "during_trip", label: t("stageDuring") },
    { val: "after_trip", label: t("stageAfter") },
  ];

  return (
    <Select value={value} onValueChange={(next) => onChange(next as StageFilterValue)}>
      <SelectTrigger aria-label={t("stageFilter")} className={cn("h-11 min-h-11 rounded-xl border-input bg-card text-sm shadow-none", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>{items.map(item => <SelectItem key={item.val} value={item.val}>{item.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}

export function ExpenseStageBadge({ stage }: { stage: ExpenseStage }) {
  const t = useAppTranslations("common");
  const label =
    stage === "preparation"
      ? t("stagePrep")
      : stage === "after_trip"
        ? t("stageAfter")
        : t("stageDuring");
  const tone =
    stage === "preparation"
      ? "bg-info text-info-foreground"
      : stage === "after_trip"
        ? "bg-accent text-accent-foreground"
        : "bg-secondary text-secondary-foreground";

  return (
    <Badge variant="secondary" className={cn("whitespace-nowrap", tone)}>
      {label}
    </Badge>
  );
}
