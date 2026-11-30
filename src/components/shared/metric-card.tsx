import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: React.ReactNode;
  sublabel?: React.ReactNode;
  badge?: React.ReactNode;
  highlight?: boolean;
  className?: string;
}

export function MetricCard({
  label,
  value,
  sublabel,
  badge,
  highlight = false,
  className,
}: MetricCardProps) {
  return (
    <Card
      className={cn(
        "border-border bg-card shadow-none",
        highlight && "border-primary/30 shadow-card",
        className
      )}
    >
      <CardContent className="flex flex-col gap-2 p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-muted-foreground">
            {label}
          </span>
          {badge}
        </div>
        <div className="min-w-0">{value}</div>
        {sublabel && (
          <div className="text-xs leading-relaxed text-muted-foreground">
            {sublabel}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
