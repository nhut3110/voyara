"use client";

import * as React from "react";
import Link from "next/link";
import { Archive, ArrowUpRight, Calendar, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MoneyDisplay } from "@/components/shared/money-display";
import { useAppTranslations } from "@/i18n/client";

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

function shortDate(iso: string) {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

export function SpaceCard({ space }: { space: SpaceCardItem }) {
  const tCommon = useAppTranslations("common");
  const tSpaces = useAppTranslations("spaces");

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

  const roleLabel =
    space.role === "owner"
      ? tCommon("roleOwner")
      : space.role === "editor"
        ? tCommon("roleEditor")
        : tCommon("roleViewer");

  return (
    <Link
      href={`/s/${encodeURIComponent(space.id)}/overview`}
      className="group block rounded-3xl transition-transform duration-200 ease-[var(--ease-voyara)] hover:-translate-y-0.5 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <article className="liquid-glass liquid-interactive flex h-full flex-col justify-between overflow-hidden rounded-3xl p-4 sm:p-5">
        {space.cover_attachment_id && (
          <div className="-mx-4 -mt-4 mb-3.5 h-28 overflow-hidden border-b border-hairline bg-muted sm:-mx-5 sm:-mt-5">
            <img
              src={`/api/v1/spaces/${encodeURIComponent(space.id)}/attachments/${encodeURIComponent(space.cover_attachment_id)}/content`}
              alt=""
              className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </div>
        )}

        <div className="space-y-3">
          {/* Top Pass Header: Currency Pill + Role/Status */}
          <div className="flex items-center justify-between gap-2">
            <span className="liquid-pill font-code inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
              {space.home_currency_code}
              {space.default_currency_code !== space.home_currency_code
                ? ` → ${space.default_currency_code}`
                : ""}
            </span>

            <div className="flex shrink-0 items-center gap-1.5">
              {space.status === "archived" && (
                <Badge variant="muted" className="gap-1 text-[11px]">
                  <Archive className="size-3" aria-hidden="true" />
                  {tCommon("archived")}
                </Badge>
              )}
              {space.role !== "owner" && (
                <Badge variant="secondary" className="text-[11px]">
                  {roleLabel}
                </Badge>
              )}
              <span
                aria-hidden="true"
                className="flex size-7 items-center justify-center rounded-full bg-secondary/75 text-muted-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground"
              >
                <ArrowUpRight className="size-3.5" />
              </span>
            </div>
          </div>

          {/* Trip Title & Itinerary Meta */}
          <div className="space-y-1">
            <h3 className="truncate text-lg leading-6 font-bold tracking-tight text-foreground">
              {space.name}
            </h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="font-code inline-flex items-center gap-1">
                <Calendar className="size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {shortDate(space.start_date)} – {shortDate(space.end_date)}
                </span>
              </span>
              {destinationSummary && (
                <span className="inline-flex min-w-0 items-center gap-1">
                  <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{destinationSummary}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Perforated Wallet Pass Ledger Footer */}
        <div className="mt-4 flex flex-col gap-2 border-t border-dashed border-border pt-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {tSpaces("spentLabel")}
            </span>
            <MoneyDisplay
              minor={space.total_spent_home_minor ?? "0"}
              currencyCode={space.home_currency_code}
              variant="row"
            />
          </div>

          {budgetBig !== null && remainingBig !== null && (
            <div className="flex flex-col gap-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/90">
                <div
                  className={
                    remainingBig < 0n
                      ? "h-full rounded-full bg-destructive transition-all duration-300"
                      : pctUsed !== null && pctUsed >= 85
                        ? "h-full rounded-full bg-warning-foreground transition-all duration-300"
                        : "h-full rounded-full bg-primary transition-all duration-300"
                  }
                  style={{ width: `${pctUsed ?? 0}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-code text-[11px] text-muted-foreground">
                  {pctUsed ?? 0}%
                </span>
                <MoneyDisplay
                  minor={
                    remainingBig >= 0n
                      ? remainingBig.toString()
                      : (-remainingBig).toString()
                  }
                  currencyCode={space.home_currency_code}
                  variant="subtle"
                  prefix={remainingBig < 0n ? "−" : undefined}
                  className={
                    remainingBig < 0n
                      ? "text-xs font-semibold text-destructive"
                      : "text-xs"
                  }
                />
              </div>
            </div>
          )}
        </div>
      </article>
    </Link>
  );
}
