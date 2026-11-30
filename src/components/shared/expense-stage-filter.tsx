"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
      className={className}
    >
      <ToggleGroupItem value="all">Tất cả</ToggleGroupItem>
      <ToggleGroupItem value="preparation">Chuẩn bị</ToggleGroupItem>
      <ToggleGroupItem value="during_trip">Trong chuyến đi</ToggleGroupItem>
      <ToggleGroupItem value="after_trip">Sau chuyến đi</ToggleGroupItem>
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
