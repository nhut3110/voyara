"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next as StageFilterValue);
      }}
      aria-label="Lọc khoản chi theo giai đoạn chuyến đi"
      className={cn("grid w-full grid-cols-4 gap-1 sm:inline-flex sm:w-auto", className)}
    >
      <ToggleGroupItem className="min-w-0 px-1 text-xs sm:px-3.5 sm:text-sm" value="all">Tất cả</ToggleGroupItem>
      <ToggleGroupItem className="min-w-0 px-1 text-xs sm:px-3.5 sm:text-sm" value="preparation">Chuẩn bị</ToggleGroupItem>
      <ToggleGroupItem className="min-w-0 px-1 text-xs sm:px-3.5 sm:text-sm" value="during_trip" aria-label="Trong chuyến đi"><span className="sm:hidden">Trong chuyến</span><span className="hidden sm:inline">Trong chuyến đi</span></ToggleGroupItem>
      <ToggleGroupItem className="min-w-0 px-1 text-xs sm:px-3.5 sm:text-sm" value="after_trip" aria-label="Sau chuyến đi"><span className="sm:hidden">Sau chuyến</span><span className="hidden sm:inline">Sau chuyến đi</span></ToggleGroupItem>
    </ToggleGroup>
  );
}

export function ExpenseStageBadge({ stage }: { stage: ExpenseStage }) {
  const tone =
    stage === "preparation"
      ? "bg-info text-info-foreground"
      : stage === "after_trip"
        ? "bg-accent text-accent-foreground"
        : "bg-secondary text-secondary-foreground";

  return (
    <Badge variant="secondary" className={tone}>
      {EXPENSE_STAGE_LABELS_VI[stage]}
    </Badge>
  );
}
