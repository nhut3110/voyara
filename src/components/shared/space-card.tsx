"use client";

import Link from "next/link";
import { Archive, ArrowRight, ArrowUpRight, Calendar, MapPin } from "lucide-react";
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
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : iso;
}

export function SpaceCard({ space }: { space: SpaceCardItem }) {
  const tCommon = useAppTranslations("common");
  const t = useAppTranslations("spaces");
  const spent = BigInt(space.total_spent_home_minor ?? "0");
  const budget = space.budget_home_minor !== null ? BigInt(space.budget_home_minor) : null;
  const remaining = budget === null ? null : budget - spent;
  const percentage = budget !== null && budget > 0n
    ? Math.min(100, Number(spent * 100n / budget)) : 0;
  const destinations = space.destinations?.map(d => d.city_label || d.country_code).join(", ");
  const roleLabel = space.role === "editor" ? tCommon("roleEditor") : tCommon("roleViewer");

  return (
    <Link
      href={`/s/${encodeURIComponent(space.id)}/overview`}
      aria-label={space.name}
      className="group block h-80 min-w-0 rounded-2xl outline-offset-4 transition-colors focus-visible:outline-2 focus-visible:outline-ring"
    >
      <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors group-hover:border-input">
        <div className="relative flex h-20 shrink-0 items-end justify-between gap-3 overflow-hidden border-b border-border/70 bg-secondary/50 px-4 py-3 sm:px-5">
          {space.cover_attachment_id ? (
            <img
              src={`/api/v1/spaces/${encodeURIComponent(space.id)}/attachments/${encodeURIComponent(space.cover_attachment_id)}/content`}
              alt=""
              className="absolute inset-0 size-full object-cover"
            />
          ) : (
            <svg aria-hidden="true" viewBox="0 0 480 80" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full text-primary/15" fill="none">
              <path d="M-20 66C78-21 125 119 234 47S384-5 501 52" stroke="currentColor" strokeWidth="1.5" strokeDasharray="5 7" />
              <circle cx="234" cy="47" r="6" fill="var(--card)" stroke="currentColor" strokeWidth="2" />
              <circle cx="395" cy="22" r="15" stroke="currentColor" />
              <circle cx="395" cy="22" r="4" fill="currentColor" />
            </svg>
          )}
          <span className="relative inline-flex items-center gap-1.5 rounded-md bg-card px-2 py-1 text-xs font-medium tabular-nums text-foreground">
            {space.home_currency_code}
            {space.default_currency_code !== space.home_currency_code && <><ArrowRight className="size-3" aria-hidden="true" />{space.default_currency_code}</>}
          </span>
          <div className="relative flex items-center gap-2">
            {space.status === "archived" && <Badge variant="muted" className="gap-1 text-xs"><Archive className="size-3" aria-hidden="true" />{tCommon("archived")}</Badge>}
            {space.role !== "owner" && <Badge variant="secondary" className="text-xs">{roleLabel}</Badge>}
            <span aria-hidden="true" className="rounded-md bg-card p-1.5 text-muted-foreground transition-colors group-hover:text-primary"><ArrowUpRight className="size-4" /></span>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col p-4 sm:p-5">
          <h3 className="line-clamp-2 h-12 shrink-0 text-lg leading-6 font-semibold tracking-tight text-foreground" title={space.name}>{space.name}</h3>
          <div className="mt-1 flex h-5 shrink-0 items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex shrink-0 items-center gap-1.5 tabular-nums"><Calendar className="size-3.5" aria-hidden="true" />{shortDate(space.start_date)} – {shortDate(space.end_date)}</span>
            {destinations && <span className="inline-flex min-w-0 items-center gap-1.5" title={destinations}><MapPin className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{destinations}</span></span>}
          </div>

          <div className="mt-3 flex min-h-8 items-baseline justify-between gap-3">
            <span className="shrink-0 text-xs text-muted-foreground">{t("spentLabel")}</span>
            <MoneyDisplay minor={spent.toString()} currencyCode={space.home_currency_code} className="min-w-0 justify-end text-right text-xl leading-7 [overflow-wrap:anywhere]" />
          </div>

          <div className="mt-auto flex h-14 shrink-0 flex-col justify-end border-t border-border/70 pt-3">
            {remaining !== null ? (
              <>
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className={remaining < 0n ? "text-destructive" : "text-muted-foreground"}>{remaining < 0n ? t("overBudgetShort") : t("remainingShort")}</span>
                  <MoneyDisplay minor={(remaining < 0n ? -remaining : remaining).toString()} currencyCode={space.home_currency_code} variant="subtle" className={remaining < 0n ? "justify-end text-right text-xs text-destructive" : "justify-end text-right text-xs"} />
                </div>
                <div role="progressbar" aria-label={t("budgetUsed")} aria-valuenow={percentage} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-1 w-full overflow-hidden rounded-full bg-muted">
                  <div className={remaining < 0n ? "h-full rounded-full bg-destructive" : percentage >= 85 ? "h-full rounded-full bg-warning-foreground" : "h-full rounded-full bg-primary"} style={{ width: `${percentage}%` }} />
                </div>
              </>
            ) : (
              <>
                <p className="text-xs leading-5 text-muted-foreground">{t("noBudgetLabel")}</p>
                <div aria-hidden="true" className="mt-2 h-1 rounded-full bg-muted" />
              </>
            )}
          </div>
        </div>
      </article>
    </Link>
  );
}
