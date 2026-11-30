import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { listExpensesForSpace } from "@/server/ledger/service";
import { Button } from "@/components/ui/button";
import { ExpensesListClient } from "@/app/s/[spaceId]/expenses/expenses-list-client";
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

  const canWrite = space.role !== "viewer" && space.status === "active";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground">
            Khoản chi
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Nhóm theo ngày thực chi tại múi giờ {space.timezone}. Tiền gốc đối soát:{" "}
            <strong>{space.home_currency_code}</strong>.
          </p>
        </div>

        {canWrite && (
          <Button asChild className="min-h-11 gap-2 px-5">
            <Link href={`/s/${encodeURIComponent(space.id)}/expenses/new`}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Thêm khoản chi</span>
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
