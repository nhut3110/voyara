import { notFound, redirect } from "next/navigation";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getTodayInTimezone } from "@/server/fx/frankfurter";
import { ExpenseForm } from "@/features/expenses/components/expense-form";

export default async function NewExpensePage({
  params,
}: {
  params: Promise<{ spaceId: string }>;
}) {
  const { spaceId } = await params;
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect(`/sign-in?next=${encodeURIComponent(`/s/${spaceId}/expenses/new`)}`);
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

  const todayInSpaceTz = getTodayInTimezone(space.timezone);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground">
          Thêm khoản chi
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Nhập nhanh số tiền, danh mục và cách quy đổi. Mọi chữ số gốc được lưu chính xác.
        </p>
      </div>

      <ExpenseForm
        space={space}
        actorUserId={session.userId}
        todayInSpaceTimezone={todayInSpaceTz}
      />
    </div>
  );
}
