import { notFound, redirect } from "next/navigation";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getExpenseDetailForSpace } from "@/server/ledger/service";
import { getTodayInTimezone } from "@/server/fx/frankfurter";
import { ExpenseDetailClient } from "@/app/s/[spaceId]/expenses/[expenseId]/expense-detail-client";

export default async function ExpenseDetailPage({
  params,
}: {
  params: Promise<{ spaceId: string; expenseId: string }>;
}) {
  const { spaceId, expenseId } = await params;
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect(
      `/sign-in?next=${encodeURIComponent(`/s/${spaceId}/expenses/${expenseId}`)}`
    );
  }

  let space, expense;
  try {
    [space, expense] = await Promise.all([
      getAuthorizedSpaceDetail({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
      }),
      getExpenseDetailForSpace({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
        expenseId,
      }),
    ]);
  } catch {
    notFound();
  }

  const todayInSpaceTz = getTodayInTimezone(space.timezone);

  return (
    <ExpenseDetailClient
      space={space}
      expense={expense}
      actorUserId={session.userId}
      todayInSpaceTimezone={todayInSpaceTz}
    />
  );
}
