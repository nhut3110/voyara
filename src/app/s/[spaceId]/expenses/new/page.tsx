import { notFound, redirect } from "next/navigation";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getTodayInTimezone } from "@/server/fx/frankfurter";
import { ExpenseForm } from "@/features/expenses/components/expense-form";
import { getServerI18n } from "@/i18n/server";

export default async function NewExpensePage({
  params,
}: {
  params: Promise<{ spaceId: string }>;
}) {
  const { spaceId } = await params;
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect(
      `/sign-in?next=${encodeURIComponent(`/s/${spaceId}/expenses/new`)}`
    );
  }

  let space;
  try {
    space = await getAuthorizedSpaceDetail({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
  } catch {
    notFound();
  }

  if (space.role === "viewer" || space.status !== "active") {
    redirect(`/s/${encodeURIComponent(space.id)}/expenses`);
  }

  const [{ t }, todayInSpaceTz] = await Promise.all([
    getServerI18n("expenses"),
    Promise.resolve(getTodayInTimezone(space.timezone)),
  ]);

  return (
    <div className="mx-auto flex max-w-[600px] flex-col gap-4">
      <h1 className="text-xl leading-7 font-bold tracking-tight text-foreground sm:text-2xl">
        {t("newTitle")}
      </h1>

      <ExpenseForm
        space={space}
        actorUserId={session.userId}
        todayInSpaceTimezone={todayInSpaceTz}
      />
    </div>
  );
}
