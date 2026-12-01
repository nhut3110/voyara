"use client";
import { useTripsDashboard } from "@/lib/trips-query";
import { ClientApiError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { CreateSpaceWizardClient } from "./wizard-client";

export function WizardShellClient({ userId }: { userId: string }) {
  const query = useTripsDashboard(userId);
  if (query.error instanceof ClientApiError && (query.error.status === 401 || query.error.status === 403)) {
    return <a href="/sign-in?next=/spaces/new">Sign in / Đăng nhập</a>;
  }
  if (!query.data) {
    if (query.isError) return <div role="alert"><p>Unable to load trip quota / Chưa tải được hạn mức chuyến đi.</p><Button onClick={() => void query.refetch()}>Retry / Thử lại</Button></div>;
    return <div role="status" aria-label="Loading trip quota" className="h-64 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />;
  }
  return <CreateSpaceWizardClient ownedCount={query.data.ownedCount} ownedLimit={query.data.ownedLimit} />;
}
