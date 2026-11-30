import { notFound, redirect } from "next/navigation";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getSpaceAnalyticsReport } from "@/server/analytics/service";
import { AnalyticsClient } from "@/app/s/[spaceId]/analytics/analytics-client";

export default async function SpaceAnalyticsPage({
  params,
}: {
  params: Promise<{ spaceId: string }>;
}) {
  const { spaceId } = await params;
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect(`/sign-in?next=${encodeURIComponent(`/s/${spaceId}/analytics`)}`);
  }

  let initialReport;
  try {
    initialReport = await getSpaceAnalyticsReport({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      filters: {},
    });
  } catch {
    notFound();
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground">
          Thống kê &amp; báo cáo
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Mọi biểu đồ đều có bảng dữ liệu truy cập tương đương và khớp 100% với danh sách khoản chi.
        </p>
      </div>

      <AnalyticsClient spaceId={spaceId} initialReport={initialReport} />
    </div>
  );
}
