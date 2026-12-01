import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { listExpensesForSpace } from "@/server/ledger/service";
import { Button } from "@/components/ui/button";
import { ExpensesListClient } from "@/app/s/[spaceId]/expenses/expenses-list-client";
import { getServerI18n } from "@/i18n/server";
import type { ExpenseStage } from "@/lib/money";

export default async function SpaceExpensesPage({
  params,
  searchParams,
}: {
  params: Promise<{ spaceId: string }>;
  searchParams: Promise<{
    stage?: string;
    category?: string;
    currency?: string;
    q?: string;
  }>;
}) {
  const { spaceId } = await params;
  const sp = await searchParams;
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect(`/sign-in?next=${encodeURIComponent(`/s/${spaceId}/expenses`)}`);
  }

  const validStage =
    sp.stage === "preparation" ||
    sp.stage === "during_trip" ||
    sp.stage === "after_trip"
      ? (sp.stage as ExpenseStage)
      : null;

  let space, initialPage;
  try {
    [space, initialPage] = await Promise.all([
      getAuthorizedSpaceDetail({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
      }),
      listExpensesForSpace({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
        filters: {
          limit: 40,
          expenseStages: validStage ? [validStage] : null,
          categorySlugs: sp.category ? [sp.category] : undefined,
          currencyCodes: sp.currency ? [sp.currency] : undefined,
          query: sp.q ?? null,
        },
      }),
    ]);
  } catch {
    notFound();
  }

  const { t } = await getServerI18n("expenses");
  const canWrite = space.role !== "viewer" && space.status === "active";

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl leading-7 font-bold tracking-tight text-foreground sm:text-2xl">
          {t("title")}
        </h1>

        {canWrite && (
          <Button
            asChild
            size="sm"
            className="hidden gap-1.5 rounded-full px-4 shadow-sm lg:inline-flex"
          >
            <Link href={`/s/${encodeURIComponent(space.id)}/expenses/new`}>
              <Plus className="size-4" aria-hidden="true" />
              <span>{t("addBtn")}</span>
            </Link>
          </Button>
        )}
      </div>

      <ExpensesListClient
        spaceId={space.id}
        homeCurrencyCode={space.home_currency_code}
        usedCurrencies={Array.from(
          new Set([
            space.home_currency_code,
            space.default_currency_code,
            ...space.trip_currencies,
            ...space.used_currencies,
          ])
        )}
        initialItems={initialPage.items}
        initialNextCursor={initialPage.next_cursor}
        initialStage={validStage ?? "all"}
        initialCategory={sp.category ?? "all"}
        initialCurrency={sp.currency ?? "all"}
        initialQuery={sp.q ?? ""}
        canWrite={canWrite}
      />
    </div>
  );
}
