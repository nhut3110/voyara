import * as React from "react";
import Link from "next/link";
import { Calendar, MapPin, Archive } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { MoneyDisplay } from "@/components/shared/money-display";

export interface SpaceCardItem {
  id: string;
  name: string;
  description?: string | null;
  start_date: string;
  end_date: string;
  home_currency_code: string;
  default_currency_code: string;
  budget_home_minor: string | null;
  total_spent_home_minor?: string;
  status: "active" | "archived";
  role: "owner" | "editor" | "viewer";
  cover_attachment_id?: string | null;
  destinations?: Array<{ country_code: string; city_label: string | null }>;
}

const ROLE_LABELS_VI: Record<"owner" | "editor" | "viewer", string> = {
  owner: "Chủ sở hữu",
  editor: "Chỉnh sửa",
  viewer: "Chỉ xem",
};

export function SpaceCard({ space }: { space: SpaceCardItem }) {
  const spentBig = BigInt(space.total_spent_home_minor ?? "0");
  const budgetBig = space.budget_home_minor
    ? BigInt(space.budget_home_minor)
    : null;
  const remainingBig = budgetBig !== null ? budgetBig - spentBig : null;
  const pctUsed =
    budgetBig && budgetBig > 0n
      ? Math.min(100, Number((spentBig * 100n) / budgetBig))
      : null;

  const destinationSummary =
    space.destinations && space.destinations.length > 0
      ? space.destinations
          .map((d) => d.city_label || d.country_code)
          .join(", ")
      : null;

  return (
    <Link
      href={`/s/${encodeURIComponent(space.id)}/overview`}
      className="group block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <Card className="h-full overflow-hidden border-border bg-card shadow-none transition-colors group-hover:border-primary/50">
        {space.cover_attachment_id ? (
          <div className="relative h-36 w-full overflow-hidden border-b border-border bg-muted">
            <img
              src={`/api/v1/spaces/${encodeURIComponent(space.id)}/attachments/${encodeURIComponent(space.cover_attachment_id)}/content`}
              alt=""
              className="size-full object-cover"
            />
          </div>
        ) : (
          <div className="flex h-20 items-center justify-between border-b border-border bg-secondary/55 px-5">
            <span className="text-xs font-semibold tracking-wider text-secondary-foreground uppercase">
              {space.home_currency_code}
              {space.default_currency_code !== space.home_currency_code
                ? ` · ${space.default_currency_code}`
                : ""}
            </span>
            <div className="flex items-center gap-1.5">
              {space.status === "archived" && (
                <Badge className="gap-1 bg-muted text-muted-foreground">
                  <Archive className="size-3" aria-hidden="true" />
                  Lưu trữ
                </Badge>
              )}
              <Badge
                variant={space.role === "owner" ? "default" : "secondary"}
              >
                {ROLE_LABELS_VI[space.role]}
              </Badge>
            </div>
          </div>
        )}

        <CardContent className="flex flex-col gap-4 p-5">
          {space.cover_attachment_id && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                {space.home_currency_code}
                {space.default_currency_code !== space.home_currency_code
                  ? ` · ${space.default_currency_code}`
                  : ""}
              </span>
              <div className="flex items-center gap-1.5">
                {space.status === "archived" && (
                  <Badge className="gap-1 bg-muted text-muted-foreground">
                    <Archive className="size-3" aria-hidden="true" />
                    Lưu trữ
                  </Badge>
                )}
                <Badge
                  variant={space.role === "owner" ? "default" : "secondary"}
                >
                  {ROLE_LABELS_VI[space.role]}
                </Badge>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <h3 className="text-lg font-semibold text-foreground group-hover:text-primary">
              {space.name}
            </h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  {space.start_date} → {space.end_date}
                </span>
              </span>
              {destinationSummary && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-4 shrink-0" aria-hidden="true" />
                  <span>{destinationSummary}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-border pt-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Tổng đã chi
              </span>
              <MoneyDisplay
                minor={space.total_spent_home_minor ?? "0"}
                currencyCode={space.home_currency_code}
                variant="row"
              />
            </div>

            {budgetBig !== null && remainingBig !== null && (
              <div className="flex flex-col gap-1.5">
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={
                      remainingBig < 0n
                        ? "h-full bg-destructive"
                        : pctUsed !== null && pctUsed >= 85
                          ? "h-full bg-warning-foreground"
                          : "h-full bg-primary"
                    }
                    style={{ width: `${pctUsed ?? 0}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">
                    {remainingBig >= 0n ? "Ngân sách còn lại" : "Vượt ngân sách"}
                  </span>
                  <MoneyDisplay
                    minor={
                      remainingBig >= 0n
                        ? remainingBig.toString()
                        : (-remainingBig).toString()
                    }
                    currencyCode={space.home_currency_code}
                    variant="subtle"
                    className={
                      remainingBig < 0n
                        ? "text-destructive font-semibold"
                        : undefined
                    }
                  />
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
