"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
    { val: "all", label: t("stageAll") },
    { val: "preparation", label: t("stagePrep") },
    { val: "during_trip", label: t("stageDuring") },
    { val: "after_trip", label: t("stageAfter") },
  ];

  return (
    <div className={cn("no-scrollbar -mx-1 overflow-x-auto px-1", className)}>
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(next) => {
          if (next) onChange(next as StageFilterValue);
        }}
        aria-label={t("filter")}
        className="liquid-card inline-flex w-max flex-nowrap gap-1 rounded-full p-1"
      >
        {items.map((item) => (
          <ToggleGroupItem
            key={item.val}
            value={item.val}
            className="min-h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs sm:text-sm font-medium transition-all duration-150 data-[state=on]:liquid-pill data-[state=on]:text-foreground data-[state=on]:font-semibold"
          >
            {item.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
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
